import KitCore
import SwiftUI

/// The kits in the app's folder, with their marks, and which of them the list shows.
@Observable
final class Library {
    struct Group: Identifiable {
        let id: String
        let kits: [Kit]
    }

    private(set) var kits: [Kit] = []
    private(set) var isOpen = false
    var filter = KitFilter()
    /// What went wrong last, to be shown.
    var problem: String?

    private var marks: [Kit.ID: Marks] = [:]

    private static let folder = URL.documentsDirectory.appending(path: "Made-up kits")

    /// Reads the kits; at the first start it makes them.
    func open() async {
        do {
            (kits, marks) = try await Self.read(Self.folder)
        } catch {
            problem = "The kits can't be read: \(error.localizedDescription)"
        }
        isOpen = true
    }

    @concurrent
    private static func read(_ folder: URL) async throws -> ([Kit], [Kit.ID: Marks]) {
        try await MadeUpKits.write(to: folder)
        let kits = try KitList.read(folder)
        return (kits, Dictionary(kits.map { ($0.id, Marks(of: $0.url)) }) { first, _ in first })
    }

    // MARK: - What the list shows

    func groups() -> [Group] {
        let shown = kits.filter { filter.shows(marks(of: $0.id)) }
        return Dictionary(grouping: shown, by: \.group).map(Group.init).sorted { $0.id < $1.id }
    }

    func count(where matches: (Marks) -> Bool) -> Int {
        kits.count { matches(marks(of: $0.id)) }
    }

    /// Every tag that a kit has.
    var tags: [String] {
        Set(marks.values.flatMap(\.tags)).sorted { $0.localizedCaseInsensitiveCompare($1) == .orderedAscending }
    }

    // MARK: - Marks

    func marks(of kit: Kit.ID) -> Marks { marks[kit] ?? Marks() }

    /// Changes the marks of a kit, in its folder too.
    func mark(_ kit: Kit, _ change: (inout Marks) -> Void) {
        var new = marks(of: kit.id)
        change(&new)
        do {
            try new.write(to: kit.url)
            marks[kit.id] = new
            filter.tags.formIntersection(tags) // one that no kit has any more is gone
        } catch {
            problem = error.localizedDescription
        }
    }

    /// Gives a kit this tag, spelled as other kits have it, or takes it off.
    func toggleTag(_ text: String, of kit: Kit) {
        let name = text.split(whereSeparator: \.isWhitespace).joined(separator: " ")
        guard !name.isEmpty else { return }
        let tag = tags.first { $0.lowercased() == name.lowercased() } ?? name
        mark(kit) { marks in
            if marks.tags.contains(tag) { marks.tags.removeAll { $0 == tag } } else { marks.tags.append(tag) }
        }
    }

    // MARK: - Shuffle: kept until the app is closed

    func kit(_ id: Kit.ID) -> Kit? { kits.first { $0.id == id } }

    func shuffle(_ pad: Pad, of kit: Kit) { change(kit) { $0.shuffle(pad) } }

    func unshuffle(_ kit: Kit) { change(kit) { $0.unshuffle() } }

    private func change(_ kit: Kit, _ change: (inout Kit) -> Void) {
        guard let place = kits.firstIndex(where: { $0.id == kit.id }) else { return }
        change(&kits[place])
    }
}
