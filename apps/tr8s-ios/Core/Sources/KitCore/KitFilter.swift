/// Which kits the list shows.
public struct KitFilter: Sendable, Equatable {
    public var favouritesOnly = false
    /// Any of these; empty: with or without tags.
    public var tags: Set<String> = []
    public var showsReviewed = false
    public var showsHidden = false

    public init() {}

    public var isNarrowed: Bool { favouritesOnly || !tags.isEmpty }

    public func shows(_ marks: Marks) -> Bool {
        (showsReviewed || !marks.reviewed) && (showsHidden || !marks.hidden) && passes(marks)
    }

    /// Does it pass, apart from having been reviewed or hidden?
    public func passes(_ marks: Marks) -> Bool {
        (marks.favourite || !favouritesOnly) && (tags.isEmpty || !tags.isDisjoint(with: marks.tags))
    }
}
