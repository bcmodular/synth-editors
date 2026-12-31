import KitCore
import SwiftUI

/// The kits, those of the Mac or the made-up ones, with their marks, and which of them the list shows.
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

    // The Mac
    private(set) var isConnected = false
    private(set) var isSyncing = false
    private(set) var synced: Date?
    /// Why the last sync failed. Not worth an alert: the phone goes on with what it has.
    private(set) var trouble: String?
    /// How many kits have marks that the Mac doesn't have yet, and those of them it has no kit for.
    private(set) var waiting = 0
    private(set) var missing: [Kit.ID] = []
    /// How many samples are still to be copied.
    private(set) var toCopy = 0 {
        didSet { UIApplication.shared.isIdleTimerDisabled = toCopy > 0 } // the copying stops when the phone locks
    }

    private var marks: [Kit.ID: Marks] = [:]
    @ObservationIgnored private var places: [Kit.ID: Int] = [:]
    @ObservationIgnored private var mirror: Mirror?
    @ObservationIgnored private var link: MacLink?
    @ObservationIgnored private var soon: Task<Void, Never>?
    @ObservationIgnored private var copying: Task<Void, Never>?
    @ObservationIgnored private var again = false

    private static let madeUp = URL.documentsDirectory.appending(path: "Made-up kits")
    private static let copy = URL.applicationSupportDirectory.appending(path: "Mac")

    /// Reads the kits that are on the phone, then syncs with the Mac. Until it is paired with one it shows made-up ones, which it makes
    /// at the first start.
    func open() async {
        if let key = Keychain.key.flatMap(PairingKey.init(kept:)), mirror == nil {
            connect(MacLink(key: key, address: UserDefaults.standard.url(forKey: "mac")))
        }
        await read()
        isOpen = true
        await sync()
    }

    private func read() async {
        do {
            if let mirror { if mirror.isFilled { show(try await Self.read(mirror.folder)) } } else { show(try await Self.readMadeUp()) }
        } catch {
            problem = "The kits can't be read: \(error.localizedDescription)"
        }
    }

    private func show(_ found: ([Kit], [Kit.ID: Marks])) {
        (kits, marks) = found
        places = Dictionary(kits.enumerated().map { ($1.id, $0) }) { first, _ in first }
        filter.tags.formIntersection(tags)
        waiting = mirror?.waiting ?? 0
    }

    @concurrent
    private static func readMadeUp() async throws -> ([Kit], [Kit.ID: Marks]) {
        try await MadeUpKits.write(to: madeUp)
        return try await read(madeUp)
    }

    @concurrent
    private static func read(_ folder: URL) async throws -> ([Kit], [Kit.ID: Marks]) {
        var kits = try KitList.read(folder)
        var marks: [Kit.ID: Marks] = [:]
        for i in kits.indices {
            let mine = Marks(of: kits[i].url)
            kits[i].restore(mine)
            marks[kits[i].id] = mine
        }
        return (kits, marks)
    }

    // MARK: - The Mac

    /// Pairs with the Mac that shows this code. Returns what went wrong. The kits that were copied before stay.
    func pair(_ code: String) async -> String? {
        guard let key = PairingKey(code: code) else { return "The code has \(PairingKey.length) letters and digits." }
        let link = MacLink(key: key)
        do { try await link.connect() } catch { return error.localizedDescription }
        Keychain.key = key.toKeep
        let isNew = mirror == nil
        copying?.cancel()
        connect(link)
        if isNew { show(([], [:])) }
        await read()
        Task { await sync() }
        return nil
    }

    private func connect(_ link: MacLink) {
        self.link = link
        mirror = Mirror(folder: Self.copy, mac: link)
        isConnected = true
        var folder = Self.copy // it can be copied again
        var values = URLResourceValues()
        values.isExcludedFromBackup = true
        try? FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        try? folder.setResourceValues(values)
    }

    /// Forgets the Mac, and removes its kits from the phone.
    func disconnect() async {
        soon?.cancel()
        copying?.cancel()
        Keychain.key = nil
        UserDefaults.standard.removeObject(forKey: "mac")
        mirror?.close()
        (mirror, link) = (nil, nil)
        (isConnected, trouble, synced, toCopy, missing) = (false, nil, nil, 0, [])
        filter = KitFilter()
        await read()
    }

    /// Gets what is new on the Mac and brings the marks together. Then it copies the samples that are not on the phone yet.
    func sync() async {
        guard !isSyncing else { return again = true }
        isSyncing = true
        defer { isSyncing = false }
        repeat {
            again = false
            if let mirror { await sync(mirror) }
        } while again
    }

    private func sync(_ mirror: Mirror) async {
        var trouble: String?
        do {
            if try await mirror.updateList() { await read() }
            try await mirror.syncMarks(of: kits) { take($1, for: $0) }
        } catch {
            trouble = error.localizedDescription
        }
        guard mirror === self.mirror else { return } // disconnected meanwhile
        (self.trouble, waiting, missing) = (trouble, mirror.waiting, mirror.missing)
        guard trouble == nil else { return }
        synced = .now
        UserDefaults.standard.set(await link?.address, forKey: "mac")
        if toCopy == 0 { copyAll(mirror) }
    }

    private func copyAll(_ mirror: Mirror) {
        copying = Task {
            let samples = await Mirror.lacking(kits)
            guard !samples.isEmpty, !Task.isCancelled else { return }
            toCopy = samples.count
            do { try await mirror.copy(samples) { toCopy = $0 } } catch {
                if mirror === self.mirror && !Task.isCancelled { trouble = error.localizedDescription } // the next sync goes on with it
            }
            if mirror === self.mirror { toCopy = 0 }
        }
    }

    private func take(_ new: Marks, for kit: Kit) {
        marks[kit.id] = new
        change(kit) {
            $0.unshuffle()
            $0.restore(new)
        }
    }

    /// Copies what is on its pads, if it isn't there yet.
    func fetch(_ kit: Kit) async throws { try await mirror?.fetch(kit) }

    // MARK: - What the list shows

    private func shown() -> [Kit] {
        kits.filter {
            let marks = marks(of: $0.id)
            return filter.shows(marks) && filter.finds($0, marks)
        }
    }

    func groups() -> [Group] {
        Dictionary(grouping: shown(), by: \.group).map(Group.init).sorted { $0.id < $1.id }
    }

    func count(where matches: (Marks) -> Bool) -> Int {
        kits.count { matches(marks(of: $0.id)) }
    }

    /// Kits that would be in the list if they weren't reviewed.
    func reviewedBehindFilter() -> Int {
        kits.count { let marks = marks(of: $0.id); return marks.reviewed && filter.passes(marks) && filter.finds($0, marks) }
    }

    /// Every tag that a kit has.
    var tags: [String] {
        Set(marks.values.flatMap(\.tags)).sorted { $0.localizedCaseInsensitiveCompare($1) == .orderedAscending }
    }

    // MARK: - Marks

    func marks(of kit: Kit.ID) -> Marks { marks[kit] ?? Marks() }

    /// Changes the marks of a kit, in its folder too, and a moment later on the Mac.
    func mark(_ kit: Kit, _ change: (inout Marks) -> Void) {
        var new = marks(of: kit.id)
        change(&new)
        do {
            try new.write(to: kit.url)
            marks[kit.id] = new
            filter.tags.formIntersection(tags) // one that no kit has any more is gone
            try mirror?.changed(kit)
        } catch {
            problem = error.localizedDescription
        }
        waiting = mirror?.waiting ?? 0
        soon?.cancel()
        soon = Task {
            try? await Task.sleep(for: .seconds(2)) // several in a row go together
            if !Task.isCancelled { await sync() }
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

    // MARK: - Shuffle

    func kit(_ id: Kit.ID) -> Kit? { places[id].map { kits[$0] } }

    func shuffle(_ pad: Pad, of kit: Kit) {
        change(kit) { $0.shuffle(pad) }
        if let now = self.kit(kit.id) { mark(now) { now.note(pad, in: &$0) } }
    }

    func unshuffle(_ kit: Kit) {
        change(kit) { $0.unshuffle() }
        mark(kit) { $0.forgetShuffle() }
    }

    private func change(_ kit: Kit, _ change: (inout Kit) -> Void) {
        if let place = places[kit.id] { change(&kits[place]) }
    }
}
