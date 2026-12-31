import Foundation
import Network

/// Looks for the TR-8S Kit Loader on the home network (Bonjour).
public enum MacFinder {
    static let service = "_tr8skits._tcp"

    /// The addresses of those that answer, as soon as there is one; none after `seconds`.
    public static func find(seconds: Double = 6) async -> [URL] {
        let (found, tell) = AsyncStream.makeStream(of: [URL].self)
        let browser = NWBrowser(for: .bonjourWithTXTRecord(type: service, domain: nil), using: .tcp)
        browser.browseResultsChangedHandler = { results, _ in tell.yield(results.compactMap(address)) }
        browser.start(queue: .global())
        let limit = Task {
            try await Task.sleep(for: .seconds(seconds))
            tell.finish()
        }
        defer {
            limit.cancel()
            browser.cancel()
        }
        for await urls in found where !urls.isEmpty { return urls }
        return []
    }

    private static func address(_ result: NWBrowser.Result) -> URL? {
        guard case .bonjour(let told) = result.metadata, let host = told["host"], let port = told["port"] else { return nil }
        return URL(string: "http://\(host):\(port)")
    }
}
