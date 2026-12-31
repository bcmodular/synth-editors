import CommonCrypto
import CryptoKit
import Foundation

/// What the phone and the Mac both know after pairing. The code that it is made from is typed once and never sent.
public struct PairingKey: Sendable {
    let key: SymmetricKey

    /// As kept in the keychain.
    public init?(kept: String) {
        guard let data = Data(base64Encoded: kept), data.count == 32 else { return nil }
        key = SymmetricKey(data: data)
    }

    public var toKeep: String { key.withUnsafeBytes { Data($0) }.base64EncodedString() }

    public static let length = 12
    /// How many letters of a code are typed, without spaces and such.
    public static func length(of code: String) -> Int { letters(code).count }
    private static func letters(_ code: String) -> [UInt8] { Array(code.uppercased().utf8.filter { UInt8(ascii: "A")...UInt8(ascii: "Z") ~= $0 || UInt8(ascii: "0")...UInt8(ascii: "9") ~= $0 }) }

    /// From the code that the Mac shows, however it is typed; nil if it can't be one. As key_of in phone_server.py.
    public init?(code: String) {
        let letters = Self.letters(code)
        guard letters.count == Self.length else { return nil }
        var made = Data(count: 32)
        let salt = Array("Kit Audition".utf8)
        let status = made.withUnsafeMutableBytes { out in
            letters.withUnsafeBytes { code in
                CCKeyDerivationPBKDF(CCPBKDFAlgorithm(kCCPBKDF2), code.bindMemory(to: CChar.self).baseAddress, letters.count, salt, salt.count,
                                     CCPseudoRandomAlgorithm(kCCPRFHmacAlgSHA256), 200_000,
                                     out.bindMemory(to: UInt8.self).baseAddress, 32)
            }
        }
        guard status == kCCSuccess else { return nil }
        key = SymmetricKey(data: made)
    }

    /// As sign in phone_server.py.
    func sign(_ parts: Data...) -> String {
        let hashes = parts.reduce(into: Data()) { $0 += Data(SHA256.hash(data: $1)) }
        return HMAC<SHA256>.authenticationCode(for: hashes, using: key).map { String(format: "%02x", $0) }.joined()
    }
}

/// Talks to the TR-8S Kit Loader on the Mac (apps/tr8s/src/kits/phone_server.py). It finds the Mac again when that has another
/// address or was started again. Requests and answers are signed, so a wrong Mac, or anything in between, is noticed.
public actor MacLink {
    public enum Failure: LocalizedError, Equatable {
        case notFound, wrongCode, stranger, refused(String)

        public var errorDescription: String? {
            switch self {
            case .notFound:
                "The Mac was not found. Is the TR-8S Kit Loader open there, and is this iPhone on the same Wi-Fi? "
                    + "Kit Audition also needs to be on under Settings › Privacy & Security › Local Network."
            case .wrongCode: "The Mac doesn't know this iPhone, or the code is not the one it shows. Connect again."
            case .stranger: "Something else than your Mac answered."
            case .refused(let why): "The Mac says: \(why)"
            }
        }
    }

    private struct Line {
        let address: URL
        let session: String
    }

    private let key: PairingKey
    private let web: Web
    private let find: @Sendable () async -> [URL]
    /// Where the Mac was last.
    public private(set) var address: URL?
    private var line: Line?
    private var connecting: Task<Line, Error>?

    public init(key: PairingKey, address: URL? = nil, web: Web = Network(), find: @escaping @Sendable () async -> [URL] = { await MacFinder.find() }) {
        (self.key, self.address, self.web, self.find) = (key, address, web, find)
    }

    /// Is the Mac there, and does it know this phone? The first time with a new code, this pairs them.
    public func connect() async throws { _ = try await connected() }

    /// what: path and query, encoded.
    func ask(_ what: String, _ body: Data? = nil) async throws -> Data {
        do {
            if let answer = try await send(what, body, over: connected()) { return answer }
            line = nil // it was started again
            if let answer = try await send(what, body, over: connected()) { return answer }
        } catch is URLError {
            line = nil
            try Task.checkCancellation()
        }
        throw Failure.notFound
    }

    /// nil: the Mac's app was started since this line was made.
    private func send(_ what: String, _ body: Data?, over line: Line) async throws -> Data? {
        guard let url = URL(string: what, relativeTo: line.address) else { throw Failure.refused("no such address") }
        var request = URLRequest(url: url, timeoutInterval: 30) // the kits' drive may have to wake up
        request.httpMethod = body == nil ? "GET" : "POST"
        request.httpBody = body
        let nonce = UUID().uuidString
        let signed = key.sign(Data(line.session.utf8), Data(nonce.utf8), Data(request.httpMethod!.utf8), Data(what.utf8), body ?? Data())
        for (name, value) in ["X-Session": line.session, "X-Nonce": nonce, "X-Signature": signed] {
            request.setValue(value, forHTTPHeaderField: name)
        }
        let (data, status, signature) = try await web.send(request)
        if status == 409 { return nil }
        if status == 403 { throw Failure.wrongCode }
        guard signature == key.sign(Data(nonce.utf8), Data("\(status)".utf8), data) else { throw Failure.stranger }
        guard status == 200 else { throw Failure.refused(String(decoding: data, as: UTF8.self)) }
        return data
    }

    // MARK: - Finding it

    /// One search at a time, whoever asks.
    private func connected() async throws -> Line {
        if let line { return line }
        let task = connecting ?? Task { try await search() }
        connecting = task
        defer { connecting = nil }
        let found = try await task.value
        (line, address) = (found, found.address)
        return found
    }

    /// First where it was, then wherever one is.
    private func search() async throws -> Line {
        var failure = Failure.notFound
        if let address {
            do { if let line = try await call(address) { return line } } catch let why as Failure { failure = why }
        }
        for address in await find() {
            do { if let line = try await call(address) { return line } } catch let why as Failure { failure = why }
        }
        throw failure
    }

    private struct Hello: Decodable { let session: String }

    /// nil: nothing there.
    private func call(_ address: URL) async throws -> Line? {
        do {
            let (data, _, _) = try await web.send(URLRequest(url: address.appending(path: "hello"), timeoutInterval: 5))
            guard let hello = try? JSONDecoder().decode(Hello.self, from: data) else { return nil }
            let line = Line(address: address, session: hello.session)
            return try await send("/here", nil, over: line) == nil ? nil : line
        } catch is URLError {
            return nil
        }
    }
}
