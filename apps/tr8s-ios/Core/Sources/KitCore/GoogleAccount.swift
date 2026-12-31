import CryptoKit
import Foundation

/// Signing in to Google, for access to Drive (OAuth with PKCE, as Google asks of iOS apps: there is no secret in the app).
public struct GoogleSignIn: Sendable {
    /// The narrower drive.file is documented only for files that the app made or the user picked one by one.
    static let scope = "https://www.googleapis.com/auth/drive"
    static let tokens = URL(string: "https://oauth2.googleapis.com/token")!

    let client: String
    private let verifier = Self.random()
    private let state = Self.random()

    /// client: "123-abc.apps.googleusercontent.com"
    public init(client: String) { self.client = client }

    /// Google comes back to the app at this scheme: the client's name backwards.
    public var scheme: String { client.split(separator: ".").reversed().joined(separator: ".") }

    private var redirect: String { "\(scheme):/signed-in" }

    /// The page to sign in on.
    public var page: URL {
        let challenge = Data(SHA256.hash(data: Data(verifier.utf8))).urlSafe
        return URL(string: "https://accounts.google.com/o/oauth2/v2/auth")!.appending(queryItems: [
            .init(name: "client_id", value: client), .init(name: "redirect_uri", value: redirect),
            .init(name: "response_type", value: "code"), .init(name: "scope", value: Self.scope),
            .init(name: "code_challenge", value: challenge), .init(name: "code_challenge_method", value: "S256"),
            .init(name: "state", value: state),
        ])
    }

    public enum Failure: LocalizedError, Equatable {
        case refused(String), noDrive, signedOut, busy

        public var errorDescription: String? {
            switch self {
            case .refused(let why): "Google refused the sign-in: \(why)"
            case .noDrive: "Google Drive was not allowed. Connect again, and tick the box for Drive."
            case .busy: "Google is busy. Try again in a while."
            case .signedOut: "Google has ended the connection. Connect again: your marks are kept."
            }
        }
    }

    /// Finishes the sign-in with the address that Google came back to.
    public func finish(_ back: URL, _ web: Web) async throws -> GoogleTokens {
        let items = URLComponents(url: back, resolvingAgainstBaseURL: false)?.queryItems ?? []
        let value = { name in items.first { $0.name == name }?.value }
        guard value("state") == state, let code = value("code") else { throw Failure.refused(value("error") ?? "no answer") }
        let answer = try await Self.ask(["client_id": client, "redirect_uri": redirect, "grant_type": "authorization_code",
                                         "code": code, "code_verifier": verifier], web)
        guard answer.scope?.split(separator: " ").contains(Substring(Self.scope)) == true, let refresh = answer.refresh_token
        else { throw Failure.noDrive }
        return GoogleTokens(refresh: refresh, access: answer.access_token, until: answer.until)
    }

    struct Answer: Decodable {
        let access_token: String
        let expires_in: Double
        let refresh_token: String?
        let scope: String?

        var until: Date { .now + expires_in - 60 }
    }

    private struct Refusal: Decodable {
        let error: String
        let error_description: String?
    }

    static func ask(_ form: [String: String], _ web: Web) async throws -> Answer {
        var request = URLRequest("POST", tokens)
        var body = URLComponents()
        body.queryItems = form.map { URLQueryItem(name: $0, value: $1) }
        request.httpBody = Data((body.percentEncodedQuery ?? "").replacing("+", with: "%2B").utf8)
        request.setValue("application/x-www-form-urlencoded", forHTTPHeaderField: "Content-Type")
        let (data, status) = try await web.send(request)
        if status == 200 { return try JSONDecoder().decode(Answer.self, from: data) }
        if status >= 500 { throw Failure.busy }
        let refusal = try? JSONDecoder().decode(Refusal.self, from: data)
        if refusal?.error == "invalid_grant" { throw Failure.signedOut }
        throw Failure.refused(refusal?.error_description ?? refusal?.error ?? "error \(status)")
    }

    private static func random() -> String { SymmetricKey(size: .bits256).withUnsafeBytes { Data($0) }.urlSafe }
}

private extension Data {
    var urlSafe: String {
        base64EncodedString().replacing("+", with: "-").replacing("/", with: "_").replacing("=", with: "")
    }
}

/// What Google gave the app: `refresh` is to be kept, in the keychain.
public struct GoogleTokens: Sendable {
    public let refresh: String
    var access = ""
    var until = Date.distantPast

    public init(refresh: String) { self.refresh = refresh }

    init(refresh: String, access: String, until: Date) {
        (self.refresh, self.access, self.until) = (refresh, access, until)
    }
}

/// A signed-in account: it has a valid access token whenever one is needed.
public actor GoogleAccount {
    private let client: String
    private let web: Web
    private var tokens: GoogleTokens
    private var asking: Task<GoogleSignIn.Answer, Error>?

    public init(client: String, tokens: GoogleTokens, web: Web) {
        (self.client, self.tokens, self.web) = (client, tokens, web)
    }

    /// fresh: the last one was refused.
    func token(fresh: Bool = false) async throws -> String {
        if !fresh && tokens.until > .now { return tokens.access }
        let task = asking ?? Task { [client, tokens, web] in // one at a time, whoever asks
            try await GoogleSignIn.ask(["client_id": client, "grant_type": "refresh_token", "refresh_token": tokens.refresh], web)
        }
        asking = task
        defer { asking = nil }
        let answer = try await task.value
        (tokens.access, tokens.until) = (answer.access_token, answer.until)
        return tokens.access
    }
}
