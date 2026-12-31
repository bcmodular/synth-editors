import Foundation

/// A folder of samples, and which one goes on which pad.
public struct Kit: Sendable, Identifiable, Hashable {
    /// Its folder, from the library's: "Made-up kits/Warm Tape".
    public let id: String
    public let url: URL
    public let pads: [Pad: String]

    public var name: String { url.lastPathComponent }
    /// The folder it is listed under.
    public var group: String { (id as NSString).deletingLastPathComponent }

    /// Its samples, ready to play. Pads whose file can't be read are left out.
    public func load() -> [Pad: Audio] {
        var sounds: [Pad: Audio] = [:]
        for (pad, file) in pads {
            sounds[pad] = try? Audio(file: url.appending(path: file))
        }
        return sounds
    }
}

/// The kits in a folder, as listed in its kits.json. The list is there so the app doesn't have to work out which sample suits
/// which pad: the TR-8S Kit Loader's rules for that stay in one place.
public struct KitList: Codable, Sendable {
    static let file = "kits.json"

    struct Entry: Codable, Sendable {
        let folder: String
        let pads: [Pad: String]
    }

    let kits: [Entry]

    public static func read(_ library: URL) throws -> [Kit] {
        let list = try JSONDecoder().decode(KitList.self, from: Data(contentsOf: library.appending(path: file)))
        return list.kits.map { Kit(id: $0.folder, url: library.appending(path: $0.folder), pads: $0.pads) }
    }

    func write(to library: URL) throws {
        let encoder = JSONEncoder()
        encoder.outputFormatting = [.prettyPrinted, .sortedKeys, .withoutEscapingSlashes]
        try encoder.encode(self).write(to: library.appending(path: Self.file), options: .atomic)
    }
}
