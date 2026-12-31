import KitCore
import SwiftUI

/// The kits by folder. One that is picked opens with the others of the list to its left and right.
struct LibraryView: View {
    @Environment(Library.self) private var library
    @State private var undone: Undone?

    /// To be scrolled to; also when it is the same kit again.
    private struct Undone: Equatable {
        let kit: Kit.ID
        let id = UUID()
    }

    var body: some View {
        @Bindable var library = library
        NavigationStack {
            list
                .navigationTitle("Kits")
                .toolbar {
                    ToolbarItemGroup(placement: .topBarLeading) { MacButtons() }
                    ToolbarItemGroup(placement: .topBarTrailing) {
                        UndoButton { undone = Undone(kit: $0) }
                        FilterMenu()
                    }
                }
                .searchable(text: $library.filter.words, prompt: "Name, folder or tag")
                .navigationDestination(for: Picked.self) { KitPager(kits: $0.kits, start: $0.kit) }
        }
        .problem($library.problem)
    }

    /// A kit, and all that were in the list then: a kit doesn't drop out from under a swipe when its marks change.
    struct Picked: Hashable {
        let kit: Kit.ID
        let kits: [Kit.ID]
    }

    @ViewBuilder private var list: some View {
        let (rows, kits) = library.list()
        let colors = library.tagColors
        if !library.isOpen {
            ProgressView("Getting the kits ready…")
        } else if library.kits.isEmpty && library.isConnected {
            NoList()
        } else if kits.isEmpty {
            NothingShown()
        } else {
            ScrollViewReader { place in
                List {
                    MacStatus()
                    if library.toCopy > 0 { Copying(left: library.toCopy) }
                    ForEach(rows) { row in
                        if let kit = row.kit {
                            NavigationLink(value: Picked(kit: kit.id, kits: kits)) { KitRow(kit: kit, tagColors: colors) }.padding(.leading, CGFloat(row.depth) * 16)
                        } else {
                            FolderRow(row: row)
                        }
                    }
                }
                .onChange(of: undone) { if let undone { withAnimation { place.scrollTo(Row.id(of: undone.kit), anchor: .center) } } }
            }
        }
    }
}

/// Press it to open or close the folder.
private struct FolderRow: View {
    @Environment(Library.self) private var library
    let row: Row

    var body: some View {
        Button { withAnimation { library.toggle(folder: row.id) } } label: {
            HStack {
                Image(systemName: "chevron.right").font(.footnote.bold()).foregroundStyle(.tint).rotationEffect(.degrees(row.isOpen ? 90 : 0))
                Text((row.id as NSString).lastPathComponent).fontWeight(.semibold)
                Spacer()
                Text("\(row.count)").foregroundStyle(.secondary)
            }
            .contentShape(.rect)
        }
        .buttonStyle(.plain)
        .padding(.leading, CGFloat(row.depth) * 16)
        .accessibilityValue(row.isOpen ? "open" : "closed")
    }
}

/// Connected, and no list of kits from the Mac yet.
private struct NoList: View {
    @Environment(Library.self) private var library

    var body: some View {
        if let trouble = library.trouble {
            ContentUnavailableView {
                Label("No kits yet", systemImage: "laptopcomputer.trianglebadge.exclamationmark")
            } description: {
                Text(trouble)
            } actions: {
                Button("Try again") { Task { await library.syncNow() } }.disabled(library.isSyncing)
                MacStatus()
            }
        } else {
            ProgressView("Getting the list of kits from the Mac…")
        }
    }
}

/// Samples are on their way from the Mac.
private struct Copying: View {
    let left: Int

    var body: some View {
        HStack {
            ProgressView()
            VStack(alignment: .leading) {
                Text("Copying from the Mac: \(left) samples left")
                Text("Keep this app open. You can listen meanwhile.").font(.caption).foregroundStyle(.secondary)
            }
        }
        .font(.footnote)
    }
}

/// Why the list is empty, and the way out.
private struct NothingShown: View {
    @Environment(Library.self) private var library

    var body: some View {
        @Bindable var library = library
        let filter = library.filter
        let reviewed = library.reviewedBehindFilter()
        ContentUnavailableView {
            Label(reviewed > 0 ? "All reviewed" : "No matching kits", systemImage: reviewed > 0 ? "checkmark.circle" : "line.3.horizontal.decrease.circle")
        } actions: {
            if reviewed > 0 { Button("Show reviewed (\(reviewed))") { library.filter.showsReviewed = true } }
            if filter.isNarrowed { Button("Show all kits") { library.filter = KitFilter() } }
        }
    }
}

private struct FilterMenu: View {
    @Environment(Library.self) private var library

    var body: some View {
        @Bindable var library = library
        Menu {
            Toggle("Favourites only (\(library.count(where: \.favourite)))", systemImage: "star", isOn: $library.filter.favouritesOnly)
            Section("Also show") {
                Toggle("Reviewed (\(library.count(where: \.reviewed)))", isOn: $library.filter.showsReviewed)
                Toggle("Hidden (\(library.count(where: \.hidden)))", isOn: $library.filter.showsHidden)
            }
            if !library.tags.isEmpty {
                Section("With any of these tags") {
                    ForEach(library.tags, id: \.self) { tag in
                        Toggle(tag, isOn: $library.filter.tags[contains: tag])
                    }
                }
            }
        } label: {
            Label("Filter", systemImage: "line.3.horizontal.decrease")
                .symbolVariant(library.filter == KitFilter() ? .none : .circle.fill)
        }
        .menuActionDismissBehavior(.disabled)
    }
}

private extension Set {
    subscript(contains element: Element) -> Bool {
        get { contains(element) }
        set { if newValue { insert(element) } else { remove(element) } }
    }
}

private struct KitRow: View {
    @Environment(Library.self) private var library
    let kit: Kit
    let tagColors: [String: Color]

    /// The tags in their colours.
    private func tagged(_ tags: [String]) -> Text {
        tags.dropFirst().reduce(colored(tags[0])) { Text("\($0)  \(colored($1))") }
    }

    private func colored(_ tag: String) -> Text { Text(tag).foregroundStyle(tagColors[tag] ?? .secondary) }

    var body: some View {
        let marks = library.marks(of: kit.id)
        HStack {
            VStack(alignment: .leading) {
                Text(kit.name)
                if !marks.tags.isEmpty { tagged(marks.tags).font(.caption).lineLimit(1) }
            }
            Spacer()
            if marks.reviewed { Image(systemName: "checkmark").foregroundStyle(.secondary).accessibilityLabel("Reviewed") }
            if marks.favourite { Image(systemName: "star.fill").foregroundStyle(.tint).accessibilityLabel("Favourite") }
        }
        .opacity(marks.hidden ? 0.45 : 1)
        .swipeActions(edge: .leading) {
            Button(marks.favourite ? "Unstar" : "Favourite", systemImage: marks.favourite ? "star.slash" : "star") {
                library.mark(kit) { $0.decide(favourite: !marks.favourite) }
            }
            .tint(.orange)
        }
        .swipeActions(edge: .trailing) {
            Button(marks.reviewed ? "Not reviewed" : "Reviewed", systemImage: "checkmark") {
                library.mark(kit) { $0.reviewed = !marks.reviewed }
            }
            .tint(.green)
            Button(marks.hidden ? "Unhide" : "Hide", systemImage: marks.hidden ? "eye" : "eye.slash") {
                library.mark(kit) { $0.decide(hidden: !marks.hidden) }
            }
            .tint(.gray)
        }
    }
}

extension View {
    /// Shows what went wrong, until it is dismissed.
    func problem(_ text: Binding<String?>) -> some View {
        alert("Something went wrong", isPresented: Binding { text.wrappedValue != nil } set: { if !$0 { text.wrappedValue = nil } }) {
        } message: {
            Text(text.wrappedValue ?? "")
        }
    }
}
