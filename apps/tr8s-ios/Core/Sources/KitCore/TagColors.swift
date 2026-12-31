/// A colour for each tag, worked out from its name as in apps/tr8s/src/window/tag_colors.py, so a tag looks alike on the Mac.
public enum TagColors {
    public static let count = 10

    /// Which of the colours. Two tags share one only when there are more tags than colours.
    public static func numbers(_ tags: some Collection<String>) -> [String: Int] {
        var given: [String: Int] = [:]
        for tag in tags.sorted(by: { $0.utf8.lexicographicallyPrecedes($1.utf8) }) {
            let hash = tag.lowercased().utf8.reduce(UInt32(0)) { $0 &* 31 &+ UInt32($1) }
            let places = (0..<count).map { (Int(hash) + $0) % count }
            given[tag] = places.first { !given.values.contains($0) } ?? places[0]
        }
        return given
    }
}
