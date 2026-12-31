import CryptoKit
import Foundation

/// The Mac's kits on the phone: the list, the samples and the marks, to listen to without a connection. Marks are changed here first.
/// At a sync the Mac gets what changed here since the last one, puts it together with what changed there (apps/tr8s/src/kits/merge.py),
/// and tells how all marks are now. Only this side remembers how they were at the last sync, once the Mac has confirmed: a sync that is
/// cut off is simply done again.
///
/// On the main actor, like the app's library: so marks can't be changed in the middle of being taken over.
@MainActor
public final class Mirror {
    private struct State: Codable, Equatable {
        /// The hash of the list that is here.
        var list: String?
        /// The marks as the Mac last told them; none for a kit without.
        var last: [Kit.ID: Marks] = [:]
        /// Kits marked here since.
        var waiting: Set<Kit.ID> = []
        /// Those of them that the Mac has no kit for.
        var missing: [Kit.ID] = []
    }

    public let folder: URL
    let mac: MacLink
    private var state = State()
    private var saved: State?
    private var fetching: [String: Task<Void, Error>] = [:]
    private var isClosed = false

    /// folder: the phone's copy.
    public init(folder: URL, mac: MacLink) {
        (self.folder, self.mac) = (folder, mac)
        if let data = try? Data(contentsOf: stateFile), let state = try? JSONDecoder().decode(State.self, from: data) { self.state = state }
    }

    private var stateFile: URL { folder.appending(path: "sync.json") }
    private var listFile: URL { folder.appending(path: KitList.file) }

    /// Is there a list to show before the Mac is asked?
    public var isFilled: Bool { FileManager.default.fileExists(atPath: listFile.path) }

    /// How many kits have marks that the Mac doesn't have yet.
    public var waiting: Int { state.waiting.count }

    /// Kits with such marks that were not on the Mac at the last sync: renamed, moved or deleted there. Their marks are kept.
    public var missing: [Kit.ID] { state.missing.filter(state.waiting.contains) }

    /// Removes the phone's copy. What is still under way writes nothing more, so a later connection doesn't find half of an old one.
    public func close() {
        isClosed = true
        fetching.values.forEach { $0.cancel() }
        try? FileManager.default.removeItem(at: folder)
    }

    /// To be asked after every wait for the Mac.
    private func checkOpen() throws { if isClosed { throw CancellationError() } }

    private func save() throws {
        try checkOpen()
        guard state != saved else { return }
        try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        try JSONEncoder().encode(state).write(to: stateFile, options: .atomic)
        saved = state
    }

    // MARK: - The list and the samples

    private struct Here: Decodable { let list: String? }

    /// Gets the list, if the Mac has another one. Returns whether it has.
    public func updateList() async throws -> Bool {
        let here = try? JSONDecoder().decode(Here.self, from: await mac.ask("/here"))
        if let list = here?.list, list == state.list, isFilled { return false }
        let data = try await mac.ask("/kits")
        try checkOpen()
        let isSame = data == (try? Data(contentsOf: listFile))
        state.list = SHA256.hash(data: data).map { String(format: "%02x", $0) }.joined()
        defer { try? save() }
        if isSame { return false }
        _ = try JSONDecoder().decode(KitList.self, from: data) // whole, before it takes the old one's place
        try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        try data.write(to: listFile, options: .atomic)
        return true
    }

    /// Does the phone have everything on the kit's pads?
    public func has(_ kit: Kit) -> Bool { Self.lacking(kit, Set(kit.pads.values)).isEmpty }

    /// Copies the samples on the kit's pads that the phone doesn't have.
    public func fetch(_ kit: Kit) async throws {
        let tasks = Self.lacking(kit, Set(kit.pads.values)).map { task(for: Sample(kit: kit, name: $0)) }
        for task in tasks { try await task.value }
    }

    public struct Sample: Sendable {
        let kit: Kit
        let name: String
        var url: URL { kit.url.appending(path: name) }
    }

    /// The samples that the phone doesn't have: first all that are on pads, then those that Shuffle can put there.
    @concurrent
    public static func lacking(_ kits: [Kit]) async -> [Sample] {
        let onPads = kits.map { Set($0.pads.values) }
        let others = zip(kits, onPads).map { Set($0.spares.values.joined()).subtracting($1) }
        return [onPads, others].flatMap { zip(kits, $0).flatMap { kit, names in lacking(kit, names).map { Sample(kit: kit, name: $0) } } }
    }

    private nonisolated static func lacking(_ kit: Kit, _ names: Set<String>) -> [String] {
        names.filter { !FileManager.default.fileExists(atPath: kit.url.appending(path: $0).path) }.sorted()
    }

    /// Copies these, a few at once. left: called with how many are still to come. One that the Mac can't read is passed over.
    public func copy(_ samples: [Sample], left: (Int) -> Void) async throws {
        for start in stride(from: 0, to: samples.count, by: 4) {
            for task in samples[start..<min(start + 4, samples.count)].map(task) {
                do { try await task.value } catch MacLink.Failure.refused {}
            }
            try Task.checkCancellation()
            try checkOpen()
            left(max(0, samples.count - start - 4))
        }
    }

    private func task(for sample: Sample) -> Task<Void, Error> {
        let path = sample.url.path
        let task = fetching[path] ?? Task {
            defer { fetching[path] = nil }
            let data = try await mac.ask("/sample?kit=\(Self.encoded(sample.kit.id))&name=\(Self.encoded(sample.name))")
            try checkOpen()
            try await Self.store(data, sample.url)
        }
        fetching[path] = task
        return task
    }

    @concurrent
    private static func store(_ data: Data, _ url: URL) async throws {
        try FileManager.default.createDirectory(at: url.deletingLastPathComponent(), withIntermediateDirectories: true)
        try data.write(to: url, options: .atomic)
    }

    private static func encoded(_ text: String) -> String {
        text.addingPercentEncoding(withAllowedCharacters: .alphanumerics.intersection(CharacterSet(charactersIn: "\u{0}"..."\u{7f}"))) ?? ""
    }

    // MARK: - Marks

    /// The marks of this kit were changed on the phone.
    public func changed(_ kit: Kit) throws {
        state.waiting.insert(kit.id)
        try save()
    }

    private struct Change: Encodable {
        let last, now: Marks
    }

    private struct Answer: Decodable {
        let marks: [Kit.ID: Marks]
        let missing: [Kit.ID]
        let failed: [Kit.ID: String]
    }

    /// Brings the marks on the phone and the Mac together. changed: called for each kit whose marks are others now.
    public func syncMarks(of kits: [Kit], changed: (Kit, Marks) -> Void) async throws {
        let sent = Dictionary(uniqueKeysWithValues: state.waiting.map { id in
            (id, Change(last: state.last[id] ?? Marks(), now: Marks(of: folder.appending(path: id))))
        })
        let answer = try JSONDecoder().decode(Answer.self, from: await mac.ask("/marks", JSONEncoder().encode(["changed": sent])))
        try checkOpen()
        for kit in kits where answer.failed[kit.id] == nil && !answer.missing.contains(kit.id) {
            if let new = take(answer.marks[kit.id] ?? Marks(), since: sent[kit.id]?.now, for: kit) { changed(kit, new) }
        }
        state.missing = answer.missing
        try save()
        if let (id, why) = answer.failed.min(by: { $0.key < $1.key }) { throw MacLink.Failure.refused("\(id): \(why)") }
    }

    /// Takes over the Mac's marks, with what was changed here since they were sent. Returns the kit's marks if they are others now.
    private func take(_ theirs: Marks, since sent: Marks?, for kit: Kit) -> Marks? {
        let last = state.last[kit.id]
        guard state.waiting.contains(kit.id) || theirs != last ?? Marks() else { return nil }
        let mine = Marks(of: kit.url)
        let both = theirs.with(changesFrom: sent ?? last ?? Marks(), to: mine)
        do { try both.write(to: kit.url) } catch { return nil } // next time again
        state.last[kit.id] = theirs == Marks() ? nil : theirs
        if both == theirs { state.waiting.remove(kit.id) } else { state.waiting.insert(kit.id) }
        return both == mine ? nil : both
    }
}
