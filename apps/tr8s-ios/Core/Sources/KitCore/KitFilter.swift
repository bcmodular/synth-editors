/// Which kits the list shows.
public struct KitFilter: Sendable, Equatable {
    public var favouritesOnly = false
    /// Any of these; empty: with or without tags.
    public var tags: Set<String> = []
    /// Each of these words is in the kit's name, its folder or its tags.
    public var words = ""
    public var showsReviewed = false
    public var showsHidden = false

    public init() {}

    public var isNarrowed: Bool { favouritesOnly || !tags.isEmpty || !words.isEmpty }

    public func finds(_ kit: Kit, _ marks: Marks) -> Bool {
        let text = "\(kit.id) \(marks.tags.joined(separator: " "))"
        return words.split(separator: " ").allSatisfy { text.localizedStandardContains($0) }
    }

    public func shows(_ marks: Marks) -> Bool {
        (showsReviewed || !marks.reviewed) && (showsHidden || !marks.hidden) && passes(marks)
    }

    /// Does it pass, apart from having been reviewed or hidden?
    public func passes(_ marks: Marks) -> Bool {
        (marks.favourite || !favouritesOnly) && (tags.isEmpty || !tags.isDisjoint(with: marks.tags))
    }
}
