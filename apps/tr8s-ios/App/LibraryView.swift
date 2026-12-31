import KitCore
import SwiftUI

/// The kits by folder. One that is picked opens with the others of the list to its left and right.
struct LibraryView: View {
    @Environment(Library.self) private var library
    @State private var favouritesOnly = false

    var body: some View {
        @Bindable var library = library
        NavigationStack {
            list
                .navigationTitle("Kits")
                .toolbar {
                    Toggle("Favourites only", systemImage: favouritesOnly ? "star.fill" : "star", isOn: $favouritesOnly)
                }
                .navigationDestination(for: Picked.self) { KitPager(kits: $0.kits, start: $0.kit) }
        }
        .alert("Something went wrong", isPresented: .constant(library.problem != nil)) {
            Button("OK") { library.problem = nil }
        } message: {
            Text(library.problem ?? "")
        }
    }

    /// A kit, and all that were in the list then: a kit doesn't drop out from under a swipe when it loses its star.
    struct Picked: Hashable {
        let kit: Kit
        let kits: [Kit]
    }

    @ViewBuilder private var list: some View {
        let groups = library.groups(favouritesOnly: favouritesOnly)
        let kits = groups.flatMap(\.kits)
        if !library.isOpen {
            ProgressView("Getting the kits ready…")
        } else if groups.isEmpty {
            ContentUnavailableView(favouritesOnly ? "No favourites yet" : "No kits", systemImage: "star")
        } else {
            List(groups) { group in
                Section(group.id) {
                    ForEach(group.kits) { kit in
                        NavigationLink(value: Picked(kit: kit, kits: kits)) { KitRow(kit: kit) }
                    }
                }
            }
        }
    }
}

private struct KitRow: View {
    @Environment(Library.self) private var library
    let kit: Kit

    var body: some View {
        let favourite = library.favourites.contains(kit.id)
        HStack {
            Text(kit.name)
            Spacer()
            if favourite {
                Image(systemName: "star.fill").foregroundStyle(.tint).accessibilityLabel("Favourite")
            }
        }
        .swipeActions(edge: .leading) {
            Button(favourite ? "Not a favourite" : "Favourite", systemImage: favourite ? "star.slash" : "star") {
                library.toggleFavourite(kit)
            }
            .tint(.orange)
        }
    }
}
