import Foundation

/// What sends a request to the Mac: the network, or in a test something that fails on purpose.
public protocol Web: Sendable {
    /// The answer, its status and its signature.
    func send(_ request: URLRequest) async throws -> (Data, Int, String)
}

public struct Network: Web {
    private let session: URLSession

    public init() {
        let settings = URLSessionConfiguration.ephemeral // keeps nothing on the phone
        settings.httpMaximumConnectionsPerHost = 4
        session = URLSession(configuration: settings)
    }

    public func send(_ request: URLRequest) async throws -> (Data, Int, String) {
        let (data, response) = try await session.data(for: request)
        let answer = response as? HTTPURLResponse
        return (data, answer?.statusCode ?? 0, answer?.value(forHTTPHeaderField: "X-Signature") ?? "")
    }
}
