import KitCore
import SwiftUI

/// The kits, those in Google Drive or the made-up ones, with their marks, and which of them the list shows.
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

    // Google Drive
    private(set) var isConnected = false
    private(set) var isSyncing = false
    private(set) var synced: Date?
    /// Why the last look into Drive failed. Not worth an alert: the phone goes on with what it has.
    private(set) var trouble: String?
    private(set) var waiting = 0
    /// How many kits are still to come of those to be downloaded.
    private(set) var toDownload = 0

    private var marks: [Kit.ID: Marks] = [:]
    @ObservationIgnored private var places: [Kit.ID: Int] = [:]
    @ObservationIgnored private var mirror: Mirror?
    @ObservationIgnored private var web: Web = Network()
    @ObservationIgnored private var soon: Task<Void, Never>?
    @ObservationIgnored private var downloading: Task<Void, Never>?
    @ObservationIgnored private var again = false

    private static let madeUp = URL.documentsDirectory.appending(path: "Made-up kits")
    private static let drive = URL.applicationSupportDirectory.appending(path: "Drive")

    /// Reads the kits that are on the phone, then looks into Drive. Without a connection to Drive it shows made-up ones, which it
    /// makes at the first start.
    func open() async {
        #if DEBUG
        await pretend()
        #endif
        if let token = Keychain.token, mirror == nil { connect(GoogleTokens(refresh: token)) }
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

    // MARK: - Google Drive

    /// The app's own ID at Google; nil in a build without one (README).
    static let client = (Bundle.main.object(forInfoDictionaryKey: "GoogleClientID") as? String).flatMap { $0.isEmpty ? nil : $0 }

    func finish(_ sign: GoogleSignIn, _ back: URL) async {
        do {
            let tokens = try await sign.finish(back, web)
            Keychain.token = tokens.refresh
            connect(tokens)
            show(([], [:]))
            await read()
            await sync()
        } catch {
            problem = error.localizedDescription
        }
    }

    private func connect(_ tokens: GoogleTokens) {
        let account = GoogleAccount(client: Self.client ?? "", tokens: tokens, web: web)
        mirror = Mirror(folder: Self.drive, drive: Drive(account: account, web: web))
        isConnected = true
        var folder = Self.drive // it can be downloaded again
        var values = URLResourceValues()
        values.isExcludedFromBackup = true
        try? FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        try? folder.setResourceValues(values)
    }

    /// Forgets the sign-in, and removes what came from Drive from the phone.
    func disconnect() async {
        soon?.cancel()
        downloading?.cancel()
        Keychain.token = nil
        mirror?.close()
        mirror = nil
        (isConnected, trouble, synced, toDownload) = (false, nil, nil, 0)
        filter = KitFilter()
        await read()
    }

    /// Gets what is new in Drive, and sends the marks made here.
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
        if trouble == nil { synced = .now }
        (self.trouble, waiting) = (trouble, mirror.waiting)
    }

    private func take(_ new: Marks, for kit: Kit) {
        marks[kit.id] = new
        change(kit) {
            $0.unshuffle()
            $0.restore(new)
        }
    }

    /// Is everything on its pads on the phone?
    func has(_ kit: Kit) -> Bool { mirror?.has(kit) ?? true }

    /// Downloads what is on its pads, if it isn't there yet.
    func fetch(_ kit: Kit) async throws { try await mirror?.fetch(kit) }

    /// Downloads all the kits that the list shows, to go on without a connection.
    func download() {
        downloading?.cancel()
        let wanted = shown().filter { !has($0) }
        toDownload = wanted.count
        downloading = Task {
            for kit in wanted {
                do { try await fetch(kit) } catch {
                    if !Task.isCancelled { (problem, toDownload) = (error.localizedDescription, 0) }
                    return
                }
                if Task.isCancelled { return }
                toDownload -= 1
            }
        }
    }

    func stopDownload() {
        downloading?.cancel()
        toDownload = 0
    }

    func removeDownloads() {
        stopDownload()
        mirror?.removeSamples(of: kits)
    }

    func size() -> String { (mirror?.size() ?? 0).formatted(.byteCount(style: .file)) }

    #if DEBUG
    /// Drive with the made-up kits in it, for trying the app without an account (README).
    private func pretend() async {
        guard UserDefaults.standard.bool(forKey: "pretendDrive"), mirror == nil else { return }
        let web = PretendDrive(delay: .milliseconds(150))
        try? await MadeUpKits.write(to: Self.madeUp)
        _ = try? await web.add(Self.madeUp)
        self.web = web
        try? FileManager.default.removeItem(at: Self.drive)
        connect(GoogleTokens(refresh: "r"))
    }
    #endif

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

    /// Changes the marks of a kit, in its folder too, and a moment later in Drive.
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
