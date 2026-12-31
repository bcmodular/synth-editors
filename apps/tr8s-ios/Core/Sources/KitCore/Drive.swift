import Foundation

/// The few things the app does in Google Drive. It reads what it is asked to; the only files it makes, changes or puts in the trash
/// are kits' marks (`Marks.file`).
public struct Drive: Sendable {
    struct Item: Codable, Sendable, Equatable {
        let id: String
        let name: String
        var mimeType: String?
        var parents: [String]?
        var md5Checksum: String?
        var modifiedTime: String?

        var isFolder: Bool { mimeType == "application/vnd.google-apps.folder" }
    }

    struct Failure: LocalizedError {
        let status: Int
        let message: String
        var errorDescription: String? { "Google Drive says: \(message)" }
    }

    static let files = URL(string: "https://www.googleapis.com/drive/v3/files")!
    static let uploads = URL(string: "https://www.googleapis.com/upload/drive/v3/files")!
    static let fields = "id,name,mimeType,parents,md5Checksum,modifiedTime"

    let account: GoogleAccount
    let web: Web

    public init(account: GoogleAccount, web: Web) { (self.account, self.web) = (account, web) }

    // MARK: - Reading

    /// Every file with this name, in the whole Drive.
    func named(_ name: String) async throws -> [Item] { try await find("name = '\(Self.quoted(name))'") }

    /// What is directly in a folder.
    func children(of folder: String) async throws -> [Item] { try await find("'\(Self.quoted(folder))' in parents") }

    func item(_ id: String) async throws -> Item {
        try decode(await send(URLRequest("GET", Self.files.appending(path: id), ["fields": Self.fields])))
    }

    func download(_ id: String) async throws -> Data {
        try await send(URLRequest("GET", Self.files.appending(path: id), ["alt": "media"]))
    }

    /// Several files at once, by their ids.
    func download(_ files: [Item]) async throws -> [String: Data] {
        try await withThrowingTaskGroup(of: (String, Data).self) { group in
            for file in files { group.addTask { (file.id, try await download(file.id)) } }
            return try await group.reduce(into: [:]) { $0[$1.0] = $1.1 }
        }
    }

    private struct Page: Decodable {
        let files: [Item]
        let nextPageToken: String?
    }

    private func find(_ what: String) async throws -> [Item] {
        var found: [Item] = []
        var query = ["q": "\(what) and trashed = false", "pageSize": "1000", "fields": "nextPageToken,files(\(Self.fields))"]
        repeat {
            let page: Page = try decode(await send(URLRequest("GET", Self.files, query)))
            found += page.files
            query["pageToken"] = page.nextPageToken
        } while query["pageToken"] != nil
        return found
    }

    private static func quoted(_ text: String) -> String {
        text.replacing("\\", with: "\\\\").replacing("'", with: "\\'")
    }

    // MARK: - Writing a kit's marks

    func createMarks(in folder: String, _ content: Data) async throws -> Item {
        let mark = "marks-\(UUID().uuidString)"
        let about = try JSONSerialization.data(withJSONObject: ["name": Marks.file, "parents": [folder]])
        var body = Data()
        for part in [about, content] {
            body += Data("--\(mark)\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n".utf8) + part + Data("\r\n".utf8)
        }
        var request = URLRequest("POST", Self.uploads, ["uploadType": "multipart", "fields": Self.fields])
        request.httpBody = body + Data("--\(mark)--".utf8)
        request.setValue("multipart/related; boundary=\(mark)", forHTTPHeaderField: "Content-Type")
        return try decode(await send(request))
    }

    func updateMarks(_ file: Item, _ content: Data) async throws -> Item {
        try check(file)
        var request = URLRequest("PATCH", Self.uploads.appending(path: file.id), ["uploadType": "media", "fields": Self.fields])
        request.httpBody = content
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        return try decode(await send(request))
    }

    /// Into Drive's trash, where it can be brought back from.
    func trashMarks(_ file: Item) async throws {
        try check(file)
        var request = URLRequest("PATCH", Self.files.appending(path: file.id), ["fields": "id"])
        request.httpBody = Data(#"{"trashed": true}"#.utf8)
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        _ = try await send(request)
    }

    /// Whatever else goes wrong: no other file is ever written to.
    private func check(_ file: Item) throws {
        guard file.name == Marks.file else { throw Failure(status: 0, message: "\(file.name) is not a file of this app") }
    }

    // MARK: - Requests

    /// A request that Drive did not carry out.
    private struct Refusal: Decodable {
        struct Problem: Decodable {
            struct Reason: Decodable { let reason: String? }
            let message: String
            let errors: [Reason]?
        }
        let error: Problem

        static func isBusy(_ status: Int, _ problem: Problem?) -> Bool {
            let tooMany = problem?.errors?.first?.reason?.contains("ateLimitExceeded") == true
            return status == 429 || status >= 500 || tooMany
        }
    }

    private enum Answer {
        case done(Data), oldToken(Failure), busy(Failure)
    }

    /// Asks again a little later when Drive is busy.
    private func send(_ request: URLRequest) async throws -> Data {
        for wait in [0.5, 1, 2, 4] {
            if case .done(let data) = try await askWithGoodToken(request) { return data }
            try await Task.sleep(for: .seconds(wait))
        }
        switch try await askWithGoodToken(request) {
        case .done(let data): return data
        case .oldToken(let failure), .busy(let failure): throw failure
        }
    }

    /// Asks again with a new token when the old one is refused.
    private func askWithGoodToken(_ request: URLRequest) async throws -> Answer {
        let answer = try await ask(request, fresh: false)
        guard case .oldToken = answer else { return answer }
        let second = try await ask(request, fresh: true)
        if case .oldToken(let failure) = second { throw failure }
        return second
    }

    private func ask(_ request: URLRequest, fresh: Bool) async throws -> Answer {
        var request = request
        request.setValue("Bearer \(try await account.token(fresh: fresh))", forHTTPHeaderField: "Authorization")
        let (data, status) = try await web.send(request)
        if 200..<300 ~= status { return .done(data) }
        let problem = try? JSONDecoder().decode(Refusal.self, from: data).error
        let failure = Failure(status: status, message: problem?.message ?? "error \(status)")
        if Refusal.isBusy(status, problem) { return .busy(failure) }
        if status == 401 { return .oldToken(failure) }
        throw failure
    }

    private func decode<T: Decodable>(_ data: Data) throws -> T { try JSONDecoder().decode(T.self, from: data) }
}
