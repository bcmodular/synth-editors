#if DEBUG
import CryptoKit
import Foundation

/// A stand-in for Google: it signs in anyone, and keeps files in memory. For the tests, and for trying the app without an account
/// (README). It understands only the requests that the app makes.
public actor PretendDrive: Web {
    struct File {
        var name: String
        var parent: String?
        var content: Data? // nil: a folder
        var trashed = false
        var modified = 0
    }

    private(set) var files: [String: File] = ["root": File(name: "My Drive")]
    /// Every request, as "GET files/12".
    private(set) var asked: [String] = []
    private var clock = 0
    /// Each of the next requests gets one of these instead of its answer; 0: no connection.
    var failures: [Int] = []
    var pageSize = 1000
    private let delay: Duration

    public init(delay: Duration = .zero) { self.delay = delay }

    func fail(_ statuses: Int...) { failures = statuses }
    func forget() { asked = [] }
    func setPageSize(_ size: Int) { pageSize = size }

    // MARK: - What is there

    /// Puts a folder of the disk with all that is in it into this folder.
    @discardableResult
    public func add(_ folder: URL, to parent: String = "root") throws -> String {
        let id = put(folder.lastPathComponent, nil, in: parent)
        for url in try FileManager.default.contentsOfDirectory(at: folder, includingPropertiesForKeys: nil) {
            if url.hasDirectoryPath { try add(url, to: id) } else { put(url.lastPathComponent, try Data(contentsOf: url), in: id) }
        }
        return id
    }

    @discardableResult
    func put(_ name: String, _ content: Data?, in parent: String) -> String {
        clock += 1
        let id = files.first { !$0.value.trashed && $0.value.parent == parent && $0.value.name == name }?.key ?? "\(name.count)-\(clock)"
        files[id] = File(name: name, parent: parent, content: content, modified: clock)
        return id
    }

    func remove(_ id: String) { files[id]?.trashed = true }

    func find(_ path: String, from top: String = "root") -> String? {
        path.split(separator: "/").reduce(top) { at, name in
            at.flatMap { at in files.first { !$0.value.trashed && $0.value.parent == at && $0.value.name == name }?.key }
        }
    }

    func text(_ path: String) -> String? { find(path).flatMap { files[$0]?.content }.map { String(decoding: $0, as: UTF8.self) } }

    // MARK: - Requests

    public func send(_ request: URLRequest) async throws -> (Data, Int) {
        let url = request.url!, method = request.httpMethod ?? "GET"
        asked.append("\(method) \(url.pathComponents.dropFirst().suffix(2).joined(separator: "/"))")
        try await Task.sleep(for: delay)
        if !failures.isEmpty {
            let status = failures.removeFirst()
            if status == 0 { throw URLError(.notConnectedToInternet) }
            return (Data(#"{"error": {"message": "failed on purpose"}}"#.utf8), status)
        }
        if url == GoogleSignIn.tokens {
            return (Data(#"{"access_token": "a", "expires_in": 3600, "refresh_token": "r", "scope": "\#(GoogleSignIn.scope)"}"#.utf8), 200)
        }
        let query = Dictionary((URLComponents(url: url, resolvingAgainstBaseURL: false)?.queryItems ?? []).map { ($0.name, $0.value ?? "") }) { $1 }
        return try answer(method, url.lastPathComponent, query, request)
    }

    private func answer(_ method: String, _ id: String, _ query: [String: String], _ request: URLRequest) throws -> (Data, Int) {
        let body = request.httpBody ?? Data()
        switch method {
        case "GET" where id == "files": return try (list(query), 200)
        case "POST": return try (json(about(create(body))), 200)
        case _ where files[id] == nil: return (Data(#"{"error": {"message": "File not found"}}"#.utf8), 404)
        case "GET" where query["alt"] == "media": return (files[id]?.content ?? Data(), 200)
        case "PATCH" where query["uploadType"] == "media": put(files[id]!.name, body, in: files[id]!.parent!)
        case "PATCH": remove(id)
        default: break
        }
        return try (json(about(id)), 200)
    }

    private func list(_ query: [String: String]) throws -> Data {
        let words = query["q"]!.split(separator: "'").map(String.init) // name = 'x' and… or 'id' in parents and…
        let byName = words[0].hasPrefix("name")
        let found = files.filter { !$0.value.trashed && (byName ? $0.value.name == words[1] : $0.value.parent == words[0]) }.keys.sorted()
        let start = Int(query["pageToken"] ?? "0")!, end = min(start + pageSize, found.count)
        var page: [String: Any] = ["files": found[start..<end].map(about)]
        if end < found.count { page["nextPageToken"] = "\(end)" }
        return try json(page)
    }

    private func create(_ body: Data) throws -> String {
        let parts = String(decoding: body, as: UTF8.self).components(separatedBy: "\r\n\r\n") // each after its headers
        let content = parts[1...].map { $0.components(separatedBy: "\r\n--")[0] }
        let about = try JSONSerialization.jsonObject(with: Data(content[0].utf8)) as! [String: Any]
        return put(about["name"] as! String, Data(content[1].utf8), in: (about["parents"] as! [String])[0])
    }

    private func about(_ id: String) -> [String: Any] {
        let file = files[id]!
        var about: [String: Any] = ["id": id, "name": file.name, "modifiedTime": String(format: "%08d", file.modified)]
        about["parents"] = file.parent.map { [$0] }
        about["mimeType"] = file.content == nil ? "application/vnd.google-apps.folder" : "application/octet-stream"
        about["md5Checksum"] = file.content.map { Insecure.MD5.hash(data: $0).map { String(format: "%02x", $0) }.joined() }
        return about
    }

    private func json(_ content: [String: Any]) throws -> Data { try JSONSerialization.data(withJSONObject: content) }
}
#endif
