import Foundation

/// What sends a request: the network, or in tests a stand-in.
public protocol Web: Sendable {
    func send(_ request: URLRequest) async throws -> (Data, Int)
}

public struct Network: Web {
    public init() {}

    public func send(_ request: URLRequest) async throws -> (Data, Int) {
        let (data, response) = try await URLSession.shared.data(for: request)
        return (data, (response as? HTTPURLResponse)?.statusCode ?? 0)
    }
}

extension URLRequest {
    init(_ method: String, _ url: URL, _ query: [String: String] = [:]) {
        self.init(url: query.isEmpty ? url : url.appending(queryItems: query.map { URLQueryItem(name: $0, value: $1) }))
        httpMethod = method
    }
}
