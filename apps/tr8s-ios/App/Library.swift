import KitCore
import SwiftUI

/// The kits in the app's folder, and which of them are favourites.
@Observable
final class Library {
    struct Group: Identifiable {
        let id: String
        let kits: [Kit]
    }

    private(set) var kits: [Kit] = []
    private(set) var favourites: Set<Kit.ID> = []
    private(set) var isOpen = false
    /// What went wrong last, to be shown.
    var problem: String?

    private static let folder = URL.documentsDirectory.appending(path: "Kits")

    /// Reads the kits; at the first start it makes them.
    func open() async {
        do {
            let (kits, favourites) = try await Self.read(Self.folder)
            self.kits = kits
            self.favourites = favourites
        } catch {
            problem = "The kits can't be read: \(error.localizedDescription)"
        }
        isOpen = true
    }

    @concurrent
    private static func read(_ folder: URL) async throws -> ([Kit], Set<Kit.ID>) {
        try await MadeUpKits.write(to: folder)
        let kits = try KitList.read(folder)
        return (kits, Set(kits.filter { Marks.isFavourite($0.url) }.map(\.id)))
    }

    func groups(favouritesOnly: Bool) -> [Group] {
        let shown = favouritesOnly ? kits.filter { favourites.contains($0.id) } : kits
        return Dictionary(grouping: shown, by: \.group).map(Group.init).sorted { $0.id < $1.id }
    }

    func toggleFavourite(_ kit: Kit) {
        let on = !favourites.contains(kit.id)
        do {
            try Marks.setFavourite(on, in: kit.url)
            if on { favourites.insert(kit.id) } else { favourites.remove(kit.id) }
        } catch {
            problem = error.localizedDescription
        }
    }
}
