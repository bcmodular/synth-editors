import Foundation

/// A kit library in Google Drive, and what the phone has of it: the list of kits, all marks, and the samples of the kits that were
/// opened. Marks are changed here first and sent when there is a connection. The TR-8S Kit Loader writes the list; Drive's own
/// app on the Mac carries both ways.
///
/// On the main actor, like the app's library: so marks can't be changed in the middle of being merged.
@MainActor
public final class Mirror {
    /// What Drive had when it was last looked at.
    struct Remote: Codable {
        var file: Drive.Item?
        var marks = Marks()
    }

    struct State: Codable {
        var library: String? // the folder with the list
        var list: Drive.Item?
        var marks: [Kit.ID: Remote] = [:]
        var waiting: Set<Kit.ID> = []
        var folders: [String: String] = [:] // which kit a folder in Drive is, "" for none
    }

    public struct NoLibrary: LocalizedError {
        public var errorDescription: String? {
            "There is no \(KitList.file) in this Google Drive yet. Open the TR-8S Kit Loader on the Mac once, with your kit folder in "
                + "Build, and give Google Drive a moment."
        }
    }

    public struct Gone: LocalizedError {
        let name: String
        public var errorDescription: String? { "\(name) is not in Google Drive. It may still be on its way from the Mac." }
    }

    public let folder: URL
    let drive: Drive
    private(set) var state = State()
    private var children: [String: [Drive.Item]] = [:]
    private var fetching: [String: Task<Void, Error>] = [:]
    private var isClosed = false

    /// folder: the phone's copy.
    public init(folder: URL, drive: Drive) {
        (self.folder, self.drive) = (folder, drive)
        if let data = try? Data(contentsOf: stateFile), let state = try? JSONDecoder().decode(State.self, from: data) { self.state = state }
    }

    private var stateFile: URL { folder.appending(path: "drive.json") }

    /// Is there a list to show before Drive is asked?
    public var isFilled: Bool { FileManager.default.fileExists(atPath: folder.appending(path: KitList.file).path) }

    /// How many kits have marks that are not in Drive yet.
    public var waiting: Int { state.waiting.count }

    /// Removes the phone's copy. What is still under way writes nothing more: a later connection must not find half of an old one,
    /// or it would take marks for removed that are in Drive.
    public func close() {
        isClosed = true
        fetching.values.forEach { $0.cancel() }
        try? FileManager.default.removeItem(at: folder)
    }

    /// To be asked after every wait for Drive.
    private func checkOpen() throws { if isClosed { throw CancellationError() } }

    private func save() throws {
        try checkOpen()
        try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        try JSONEncoder().encode(state).write(to: stateFile, options: .atomic)
    }

    // MARK: - The list

    /// Gets the list if there is a new one. Returns whether there was.
    public func updateList() async throws -> Bool {
        let found = try await drive.named(KitList.file).sorted { ($0.modifiedTime ?? "") > ($1.modifiedTime ?? "") }
        guard let file = found.first(where: { $0.id == state.list?.id }) ?? found.first, let library = file.parents?.first
        else { throw NoLibrary() }
        let isSame = Self.same(file, state.list) && library == state.library
        if isFilled && isSame { return false }
        let data = try await drive.download(file.id)
        try checkOpen()
        let kits = Set(try JSONDecoder().decode(KitList.self, from: data).kits.map(\.folder)) // whole, before it takes the old one's place
        try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        try data.write(to: folder.appending(path: KitList.file), options: .atomic)
        (state.library, state.list) = (library, file)
        state.folders = state.folders.filter { kits.contains($0.value) } // others may have a new name
        children = [:]
        try save()
        return true
    }

    // MARK: - Samples

    /// Does the phone have everything on the kit's pads?
    public func has(_ kit: Kit) -> Bool { missing(kit).isEmpty }

    private func missing(_ kit: Kit) -> [String] {
        Set(kit.pads.values).filter { !FileManager.default.fileExists(atPath: kit.url.appending(path: $0).path) }.sorted()
    }

    /// Downloads the samples on the kit's pads that the phone doesn't have.
    public func fetch(_ kit: Kit) async throws {
        let tasks = missing(kit).map { sample in
            let path = "\(kit.id)/\(sample)"
            let task = fetching[path] ?? Task { try await fetch(path, to: kit.url.appending(path: sample)) }
            fetching[path] = task
            return task
        }
        for task in tasks { try await task.value }
    }

    private func fetch(_ path: String, to url: URL) async throws {
        defer { fetching[path] = nil }
        let file = try await find(path)
        let data = try await drive.download(file.id)
        try checkOpen()
        try await Self.store(data, url)
    }

    @concurrent
    private static func store(_ data: Data, _ url: URL) async throws {
        try FileManager.default.createDirectory(at: url.deletingLastPathComponent(), withIntermediateDirectories: true)
        try data.write(to: url, options: .atomic)
    }

    /// A file or folder by its path in the library. What the folders hold is remembered, but looked at again before giving up.
    private func find(_ path: String) async throws -> Drive.Item {
        if let item = try await walk(path) { return item }
        children = [:]
        guard let item = try await walk(path) else { throw Gone(name: path) }
        return item
    }

    private func walk(_ path: String) async throws -> Drive.Item? {
        guard let library = state.library else { throw NoLibrary() }
        var at = Drive.Item(id: library, name: "")
        for name in path.split(separator: "/") {
            guard let next = try await inside(at.id).first(where: { $0.name == name }) else { return nil }
            at = next
        }
        return at
    }

    private func inside(_ folder: String) async throws -> [Drive.Item] {
        if let known = children[folder] { return known }
        let found = try await drive.children(of: folder)
        children[folder] = found
        return found
    }

    /// The samples' size on the phone, in bytes.
    public func size() -> Int {
        let files = FileManager.default.enumerator(at: folder, includingPropertiesForKeys: [.fileSizeKey])
        return files?.reduce(0) { $0 + ((($1 as? URL)?.resourceValue(\.fileSize)) ?? 0) } ?? 0
    }

    /// Removes the samples from the phone. The list and the marks stay.
    public func removeSamples(of kits: [Kit]) {
        for kit in kits {
            let files = FileManager.default.enumerator(at: kit.url, includingPropertiesForKeys: nil)?.allObjects as? [URL] ?? []
            for file in files where file.lastPathComponent != Marks.file && !file.hasDirectoryPath { try? FileManager.default.removeItem(at: file) }
        }
    }

    // MARK: - Marks

    /// The marks of this kit were changed on the phone.
    public func changed(_ kit: Kit) throws {
        state.waiting.insert(kit.id)
        try save()
    }

    /// Brings the marks on the phone and in Drive together. changed: called for each kit whose marks are others now.
    public func syncMarks(of kits: [Kit], changed: (Kit, Marks) -> Void) async throws {
        let kits = Dictionary(kits.map { ($0.id, $0) }) { first, _ in first }
        let there = try await marksInDrive(kits)
        defer { try? save() } // also of what was done before the connection was lost
        let news = kits.values.filter { !Self.same(there[$0.id], state.marks[$0.id]?.file) }
        for start in stride(from: 0, to: news.count, by: 8) {
            try await bring(news[start..<min(start + 8, news.count)], there, changed)
        }
        state.waiting.formIntersection(kits.keys) // the folders of others are gone
        for kit in state.waiting.sorted().compactMap({ kits[$0] }) { try await send(kit) }
    }

    /// Gets the marks of a few kits at once.
    private func bring(_ kits: ArraySlice<Kit>, _ there: [Kit.ID: Drive.Item], _ changed: (Kit, Marks) -> Void) async throws {
        let contents = try await drive.download(kits.compactMap { there[$0.id] })
        try checkOpen()
        for kit in kits {
            let file = there[kit.id]
            if let new = take(file, file.flatMap { contents[$0.id] }, for: kit) { changed(kit, new) }
        }
    }

    private static func same(_ one: Drive.Item?, _ other: Drive.Item?) -> Bool {
        one?.id == other?.id && one?.md5Checksum == other?.md5Checksum
    }

    /// The kits' marks files. Should a kit have two, the newer one counts.
    private func marksInDrive(_ kits: [Kit.ID: Kit]) async throws -> [Kit.ID: Drive.Item] {
        var found: [Kit.ID: Drive.Item] = [:]
        for file in try await drive.named(Marks.file).sorted(by: { ($0.modifiedTime ?? "") < ($1.modifiedTime ?? "") }) {
            if let parent = file.parents?.first, let kit = try await path(of: parent), kits[kit] != nil { found[kit] = file }
        }
        return found
    }

    /// The path in the library of a folder in Drive, or nil for one that is somewhere else.
    private func path(of folder: String) async throws -> String? {
        if let known = state.folders[folder] { return known.isEmpty ? nil : known }
        let item = try await drive.item(folder)
        var path = "" // the top of the Drive
        if let parent = item.parents?.first {
            if parent == state.library { path = item.name } else if let above = try await self.path(of: parent) { path = "\(above)/\(item.name)" }
        }
        state.folders[folder] = path
        return path.isEmpty ? nil : path
    }

    /// Puts what Drive has now together with what was changed on the phone. Returns the kit's marks if they are others now.
    private func take(_ file: Drive.Item?, _ content: Data?, for kit: Kit) -> Marks? {
        let mine = Marks(of: kit.url)
        let last = state.marks[kit.id]?.marks ?? Marks()
        let local = kit.url.appending(path: Marks.file)
        try? FileManager.default.removeItem(at: local)
        if let content { // as it is, for what else is in it
            try? FileManager.default.createDirectory(at: kit.url, withIntermediateDirectories: true)
            try? content.write(to: local, options: .atomic)
        }
        let theirs = Marks(of: kit.url)
        let both = theirs.with(changesFrom: last, to: mine)
        try? both.write(to: kit.url) // a damaged file is left alone
        state.marks[kit.id] = file.map { Remote(file: $0, marks: theirs) }
        if both == theirs { state.waiting.remove(kit.id) } else { state.waiting.insert(kit.id) }
        return both == mine ? nil : both
    }

    /// Sends the marks of one kit.
    private func send(_ kit: Kit) async throws {
        try checkOpen()
        let mine = Marks(of: kit.url)
        let content = try? Data(contentsOf: kit.url.appending(path: Marks.file))
        let old = state.marks[kit.id]?.file
        var new: Drive.Item?
        switch (old, content) {
        case (let old?, let content?): new = try await drive.updateMarks(old, content)
        case (let old?, nil): try await drive.trashMarks(old)
        case (nil, let content?):
            let folder = try await find(kit.id).id
            new = try await drive.createMarks(in: folder, content)
            state.folders[folder] = kit.id
        case (nil, nil): break
        }
        try checkOpen()
        state.marks[kit.id] = new.map { Remote(file: $0, marks: mine) }
        if Marks(of: kit.url) == mine { state.waiting.remove(kit.id) } // else it was changed again meanwhile
        try save()
    }
}

private extension URL {
    func resourceValue<T>(_ key: KeyPath<URLResourceValues, T?>) -> T? {
        try? resourceValues(forKeys: [.fileSizeKey])[keyPath: key]
    }
}
