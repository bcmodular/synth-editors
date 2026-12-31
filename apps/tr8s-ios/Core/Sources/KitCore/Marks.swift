import Foundation

/// The tags of a kit, whether it is a favourite, hidden or reviewed, and what Shuffle put on its pads: in the small file the TR-8S Kit Loader keeps in each kit
/// folder. It follows the rules of apps/tr8s/src/kits/kit_marks.py and shuffled.py. Whatever else is in the file stays.
public struct Marks: Sendable, Equatable {
    static let file = "tr8s-kit.json"

    public var tags: [String] = []
    public private(set) var favourite = false
    /// Not wanted. Never a favourite too.
    public private(set) var hidden = false
    /// Listened to: done with, in this app.
    public var reviewed = false
    /// The samples of the pads that Shuffle changed, by the pad's name.
    var pads: [String: String] = [:]

    public init() {}

    public mutating func forgetShuffle() { pads = [:] }

    mutating func star(_ on: Bool) {
        favourite = on
        if on { hidden = false }
    }

    mutating func hide(_ on: Bool) {
        hidden = on
        if on { favourite = false }
    }

    /// Who makes a kit a favourite or hides it has listened to it. Taking that back does not undo the listening.
    public mutating func decide(favourite on: Bool) {
        star(on)
        if on { reviewed = true }
    }

    public mutating func decide(hidden on: Bool) {
        hide(on)
        if on { reviewed = true }
    }

    /// These, with what was changed between two others.
    public func with(changesFrom old: Marks, to new: Marks) -> Marks {
        var both = self
        if new.favourite != old.favourite { both.star(new.favourite) }
        if new.hidden != old.hidden { both.hide(new.hidden) }
        if new.reviewed != old.reviewed { both.reviewed = new.reviewed }
        both.tags.removeAll { old.tags.contains($0) && !new.tags.contains($0) }
        both.tags += new.tags.filter { !old.tags.contains($0) && !both.tags.contains($0) }
        for pad in Set(old.pads.keys).union(new.pads.keys) where new.pads[pad] != old.pads[pad] { both.pads[pad] = new.pads[pad] }
        return both
    }

    /// The file is there, but isn't one of ours, or is damaged. It is left alone.
    public struct NotMarks: LocalizedError {
        public var errorDescription: String? { "The kit's \(file) can't be read, so it was left as it is." }
    }

    /// Those of this kit folder; none if its file can't be read.
    public init(of folder: URL) {
        guard let content = try? Self.content(folder) else { return }
        for case let tag as String in content["tags"] as? [Any] ?? [] where !tag.allSatisfy(\.isWhitespace) {
            if !tags.contains(tag) { tags.append(tag) }
        }
        pads = (content["pads"] as? [String: Any] ?? [:]).compactMapValues { $0 as? String }
        hidden = content["hidden"] as? Bool == true
        reviewed = content["reviewed"] as? Bool == true
        if content["favourite"] as? Bool == true { star(true) }
    }

    /// Saves these in the kit's file, or removes it when nothing is left in it.
    public func write(to folder: URL) throws {
        var content = try Self.content(folder)
        content["tags"] = tags.isEmpty ? nil : tags
        content["pads"] = pads.isEmpty ? nil : pads
        for (key, on) in ["favourite": favourite, "hidden": hidden, "reviewed": reviewed] {
            content[key] = on ? true : nil
        }
        let url = folder.appending(path: Self.file)
        if !content.isEmpty {
            try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
            let options: JSONSerialization.WritingOptions = [.prettyPrinted, .sortedKeys, .withoutEscapingSlashes]
            try JSONSerialization.data(withJSONObject: content, options: options).write(to: url, options: .atomic)
        } else if FileManager.default.fileExists(atPath: url.path) {
            try FileManager.default.removeItem(at: url)
        }
    }

    private static func content(_ folder: URL) throws -> [String: Any] {
        let url = folder.appending(path: file)
        guard FileManager.default.fileExists(atPath: url.path) else { return [:] }
        guard let content = try? JSONSerialization.jsonObject(with: Data(contentsOf: url)) as? [String: Any]
        else { throw NotMarks() }
        return content
    }
}

/// As in the file: only what is there.
extension Marks: Codable {
    private enum Key: CodingKey { case tags, favourite, hidden, reviewed, pads }

    public init(from decoder: Decoder) throws {
        let content = try decoder.container(keyedBy: Key.self)
        tags = try content.decodeIfPresent([String].self, forKey: .tags) ?? []
        pads = try content.decodeIfPresent([String: String].self, forKey: .pads) ?? [:]
        hidden = try content.decodeIfPresent(Bool.self, forKey: .hidden) ?? false
        reviewed = try content.decodeIfPresent(Bool.self, forKey: .reviewed) ?? false
        if try content.decodeIfPresent(Bool.self, forKey: .favourite) ?? false { star(true) }
    }

    public func encode(to encoder: Encoder) throws {
        var content = encoder.container(keyedBy: Key.self)
        if !tags.isEmpty { try content.encode(tags, forKey: .tags) }
        if !pads.isEmpty { try content.encode(pads, forKey: .pads) }
        for (key, on) in [(Key.favourite, favourite), (.hidden, hidden), (.reviewed, reviewed)] where on { try content.encode(true, forKey: key) }
    }
}
