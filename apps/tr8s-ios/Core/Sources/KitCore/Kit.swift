import Foundation

/// A folder of samples, and which one is on which pad.
public struct Kit: Sendable, Identifiable, Hashable {
    /// Its folder, from the library's: "Dusty/Warm Tape".
    public let id: String
    public let url: URL
    public private(set) var pads: [Pad: String]
    /// The samples that suit a pad and are on none, as it came. What Shuffle takes off a pad joins them.
    let spares: [Pad: [String]]
    private let own: [Pad: String]

    init(id: String, url: URL, pads: [Pad: String], spares: [Pad: [String]] = [:]) {
        self.id = id
        self.url = url
        self.pads = pads
        self.spares = spares
        own = pads
    }

    public var name: String { url.lastPathComponent }
    /// The folder it is listed under.
    public var group: String { (id as NSString).deletingLastPathComponent }
    public var isShuffled: Bool { pads != own }

    public func sample(on pad: Pad) -> URL? {
        pads[pad].map { url.appending(path: $0) }
    }

    /// What Shuffle would put on this pad: the next of its samples that is on no pad, so that every one comes by.
    public func another(for pad: Pad) -> String? {
        let now = pads[pad] ?? ""
        let free = Set((spares[pad] ?? []) + [own[pad]].compactMap(\.self)).subtracting(pads.values)
        return free.min { ($0 <= now ? 1 : 0, $0) < ($1 <= now ? 1 : 0, $1) }
    }

    public mutating func shuffle(_ pad: Pad) {
        if let next = another(for: pad) { pads[pad] = next }
    }

    /// Every pad as it came.
    public mutating func unshuffle() { pads = own }

    /// Puts back what Shuffle left on the pads. A sample that is not in the kit any more doesn't count.
    public mutating func restore(_ marks: Marks) {
        let samples = Set(own.values).union(spares.values.joined())
        for (name, sample) in marks.pads {
            if let pad = Pad(rawValue: name), samples.contains(sample) { pads[pad] = sample }
        }
    }

    /// Notes what is on this pad now, to be kept; as it came, there is nothing to keep.
    public func note(_ pad: Pad, in marks: inout Marks) {
        marks.pads[pad.rawValue] = pads[pad] == own[pad] ? nil : pads[pad]
    }

    /// Its samples by file, ready to play, taken from `known` where they are there already. Those that can't be read are left out.
    public func load(_ known: [URL: Audio] = [:]) -> [URL: Audio] {
        var sounds: [URL: Audio] = [:]
        for url in Pad.allCases.compactMap(sample) {
            sounds[url] = known[url] ?? (try? Audio(file: url))
        }
        return sounds
    }
}

/// The kits in a folder, as listed in its tr8s-kits.json. The list is there so the app doesn't have to work out which sample suits
/// which pad: the TR-8S Kit Loader's rules for that stay in one place.
public struct KitList: Codable, Sendable {
    static let file = "tr8s-kits.json"

    struct Entry: Codable, Sendable {
        let folder: String
        let pads: [Pad: String]
        var spares: [Pad: [String]]?
    }

    let kits: [Entry]

    public static func read(_ library: URL) throws -> [Kit] {
        let list = try JSONDecoder().decode(KitList.self, from: Data(contentsOf: library.appending(path: file)))
        return list.kits.map {
            Kit(id: $0.folder, url: library.appending(path: $0.folder), pads: $0.pads, spares: $0.spares ?? [:])
        }
    }

    func write(to library: URL) throws {
        let encoder = JSONEncoder()
        encoder.outputFormatting = [.prettyPrinted, .sortedKeys, .withoutEscapingSlashes]
        try encoder.encode(self).write(to: library.appending(path: Self.file), options: .atomic)
    }
}
