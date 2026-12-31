import Foundation
import Testing
@testable import KitCore

struct GoogleSignInTests {
    let sign = GoogleSignIn(client: "123-abc.apps.googleusercontent.com")

    private func back(_ query: String) -> URL { URL(string: "\(sign.scheme):/signed-in?\(query)")! }

    private var state: String {
        URLComponents(url: sign.page, resolvingAgainstBaseURL: false)!.queryItems!.first { $0.name == "state" }!.value!
    }

    @Test func theAnswerIsExchangedForTokens() async throws {
        #expect(sign.scheme == "com.googleusercontent.apps.123-abc")
        let tokens = try await sign.finish(back("state=\(state)&code=4/x%2By"), PretendDrive())
        #expect(tokens.refresh == "r" && tokens.access == "a")
    }

    @Test func anAnswerToAnotherQuestionIsRefused() async {
        await #expect(throws: GoogleSignIn.Failure.refused("no answer")) { try await sign.finish(back("state=other&code=1"), PretendDrive()) }
        await #expect(throws: GoogleSignIn.Failure.refused("access_denied")) {
            try await sign.finish(back("state=\(state)&error=access_denied"), PretendDrive())
        }
    }

    struct Answers: Web {
        let status: Int
        let text: String
        func send(_: URLRequest) async throws -> (Data, Int) { (Data(text.utf8), status) }
    }

    @Test func withoutTheTickForDriveItSaysSo() async {
        let web = Answers(status: 200, text: #"{"access_token": "a", "expires_in": 1, "refresh_token": "r", "scope": "openid"}"#)
        await #expect(throws: GoogleSignIn.Failure.noDrive) { try await sign.finish(back("state=\(state)&code=1"), web) }
    }

    @Test func aConnectionThatGoogleEndedSaysSo() async {
        let account = GoogleAccount(client: "c", tokens: .init(refresh: "r"), web: Answers(status: 400, text: #"{"error": "invalid_grant"}"#))
        await #expect(throws: GoogleSignIn.Failure.signedOut) { try await account.token() }
    }
}

/// A library in a pretend Drive, inside other folders, and a phone.
@MainActor
struct MirrorTests {
    let web = PretendDrive()
    let phone: Folder
    let mirror: Mirror
    let top = "Computer/MusicProd"

    init() async throws {
        let disk = try Folder()
        let library = disk.url.appending(path: "Kits")
        for kit in ["Dusty/Größe's", "Dusty/Tape", "Hard/Line"] {
            let folder = library.appending(path: kit)
            try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
            for sample in ["Kick.wav", "Kick 2.wav", "Snare.wav"] { try Data("\(kit) \(sample)".utf8).write(to: folder.appending(path: sample)) }
        }
        try KitList(kits: ["Dusty/Größe's", "Dusty/Tape", "Hard/Line"].map {
            .init(folder: $0, pads: [.BD: "Kick.wav", .SD: "Snare.wav"], spares: [.BD: ["Kick 2.wav"]])
        }).write(to: library)
        let computer = await web.put("Computer", nil, in: "root")
        let drive = await web.put("MusicProd", nil, in: computer)
        try await web.add(library, to: drive)
        phone = try Folder()
        mirror = Self.mirror(phone, web)
        _ = try await mirror.updateList()
    }

    static func mirror(_ phone: Folder, _ web: PretendDrive) -> Mirror {
        let account = GoogleAccount(client: "c", tokens: .init(refresh: "r"), web: web)
        return Mirror(folder: phone.url.appending(path: "Drive"), drive: Drive(account: account, web: web))
    }

    func kits() throws -> [Kit] { try KitList.read(mirror.folder) }

    @discardableResult
    func sync(_ mirror: Mirror? = nil) async throws -> [String: Marks] {
        var changed: [String: Marks] = [:]
        try await (mirror ?? self.mirror).syncMarks(of: kits()) { changed[$0.id] = $1 }
        return changed
    }

    /// As the app does it.
    func mark(_ kit: Kit, _ change: (inout Marks) -> Void) throws {
        var marks = Marks(of: kit.url)
        change(&marks)
        try marks.write(to: kit.url)
        try mirror.changed(kit)
    }

    /// As the Mac does it, over Drive.
    func markOnMac(_ kit: Kit, _ text: String?) async {
        let folder = await web.find("\(top)/Kits/\(kit.id)")!
        if let text { await web.put(Marks.file, Data(text.utf8), in: folder) } else { await web.remove(web.find(Marks.file, from: folder)!) }
    }

    func marksInDrive(_ kit: Kit) async -> String? { await web.text("\(top)/Kits/\(kit.id)/\(Marks.file)")?.filter { !$0.isWhitespace } }

    @Test func theListIsFetchedOnlyWhenItIsNew() async throws {
        #expect(try kits().map(\.id) == ["Dusty/Größe's", "Dusty/Tape", "Hard/Line"])
        #expect(try await !mirror.updateList())
        #expect(try await !Self.mirror(phone, web).updateList()) // nor after a restart
        let library = await web.find("\(top)/Kits")!
        await web.put(KitList.file, Data(#"{"kits": [{"folder": "Hard/Line", "pads": {}}]}"#.utf8), in: library)
        #expect(try await mirror.updateList())
        #expect(try kits().count == 1)
        await web.put(KitList.file, Data("{ half a li".utf8), in: library)
        await #expect(throws: DecodingError.self) { try await mirror.updateList() }
        #expect(try kits().count == 1)
    }

    @Test func aDriveWithoutAListSaysWhatToDo() async throws {
        await #expect(throws: Mirror.NoLibrary.self) { try await Self.mirror(Folder(), PretendDrive()).updateList() }
    }

    @Test func onlyWhatIsOnThePadsIsDownloaded() async throws {
        await web.setPageSize(1) // the lists come in many pages
        var kit = try kits()[0]
        #expect(!mirror.has(kit))
        try await mirror.fetch(kit)
        #expect(mirror.has(kit))
        #expect(try String(contentsOf: #require(kit.sample(on: .BD)), encoding: .utf8) == "Dusty/Größe's Kick.wav")
        kit.shuffle(.BD)
        #expect(!mirror.has(kit))
        await web.forget()
        try await mirror.fetch(kit)
        try await mirror.fetch(kit)
        #expect(await web.asked.count == 1) // one sample, once; it knew where
        mirror.removeSamples(of: [kit])
        #expect(!mirror.has(kit))
    }

    @Test func aSampleThatCameLaterIsFound() async throws {
        let kit = try kits()[0]
        let folder = await web.find("\(top)/Kits/\(kit.id)")!
        let snare = await web.find("Snare.wav", from: folder)!
        await web.remove(snare)
        await #expect(throws: Mirror.Gone.self) { try await mirror.fetch(kit) }
        await web.put("Snare.wav", Data("new".utf8), in: folder)
        try await mirror.fetch(kit)
        #expect(mirror.has(kit))
    }

    @Test func marksGoToDriveAndComeBack() async throws {
        let kits = try kits()
        try mark(kits[0]) { $0.reviewed = true }
        #expect(mirror.waiting == 1)
        #expect(try await sync().isEmpty)
        #expect(await marksInDrive(kits[0]) == #"{"reviewed":true}"# && mirror.waiting == 0)
        await markOnMac(kits[0], #"{"reviewed": true, "favourite": true, "later": 1}"#)
        await markOnMac(kits[2], #"{"tags": ["Loud"]}"#)
        let changed = try await sync()
        #expect(Set(changed.keys) == [kits[0].id, kits[2].id] && changed[kits[0].id]?.favourite == true)
        try mark(kits[0]) { $0.star(false); $0.reviewed = false }
        try await sync()
        #expect(await marksInDrive(kits[0]) == #"{"later":1}"#) // what is not of this app stays
        try mark(kits[2]) { $0.tags = [] }
        try await sync()
        #expect(await marksInDrive(kits[2]) == nil)
        await web.forget()
        try await sync()
        #expect(await web.asked == ["GET v3/files"]) // nothing new: one question
    }

    @Test func changesOnBothSidesAreBothKept() async throws {
        let kit = try kits()[1]
        await markOnMac(kit, #"{"tags": ["Dry", "Old"], "favourite": true}"#)
        try await sync()
        try mark(kit) { $0.reviewed = true; $0.tags = ["Dry", "Phone"] }
        await markOnMac(kit, #"{"tags": ["Dry", "Old", "Mac"], "hidden": true}"#)
        let both = try await sync()[kit.id]
        #expect(both?.tags == ["Dry", "Mac", "Phone"] && both?.reviewed == true && both?.hidden == true && both?.favourite == false)
        #expect(await marksInDrive(kit) == #"{"hidden":true,"reviewed":true,"tags":["Dry","Mac","Phone"]}"#)
        await markOnMac(kit, nil) // all taken off there
        #expect(try await sync()[kit.id] == Marks())
    }

    @Test func withoutAConnectionMarksWait() async throws {
        let kit = try kits()[1]
        try mark(kit) { $0.star(true) }
        await web.fail(0)
        await #expect(throws: URLError.self) { try await sync() }
        let restarted = Self.mirror(phone, web)
        #expect(restarted.waiting == 1)
        await web.fail(503) // while asking for a token: next time
        await #expect(throws: GoogleSignIn.Failure.busy) { try await sync(restarted) }
        _ = try await restarted.drive.account.token()
        await web.fail(503, 401) // busy, then a token that is no longer good
        try await sync(restarted)
        #expect(restarted.waiting == 0)
        #expect(await marksInDrive(kit) == #"{"favourite":true}"#)
    }

    @Test func disconnectingInTheMiddleOfASyncLeavesNothingBehind() async throws {
        let slow = PretendDrive(delay: .milliseconds(40))
        try await slow.add(Folder.library(["Dusty/Tape"], marks: #"{"favourite": true}"#))
        let phone = try Folder(), mirror = Self.mirror(phone, slow)
        _ = try await mirror.updateList()
        let kits = try KitList.read(mirror.folder)
        let sync = Task { try await mirror.syncMarks(of: kits) { _, _ in } }
        try await Task.sleep(for: .milliseconds(60))
        mirror.close()
        await #expect(throws: CancellationError.self) { try await sync.value }
        #expect(!FileManager.default.fileExists(atPath: mirror.folder.path))
    }

    @Test func marksElsewhereAndDamagedOnesAreLeftAlone() async throws {
        let kit = try kits()[1]
        await web.put(Marks.file, Data(#"{"hidden": true}"#.utf8), in: "root")
        await web.put(Marks.file, Data(#"{"hidden": true}"#.utf8), in: await web.put("Other kits", nil, in: "root"))
        await markOnMac(kit, "{ damaged")
        #expect(try await sync().isEmpty)
        #expect(throws: Marks.NotMarks.self) { try mark(kit) { $0.star(true) } }
        try await sync()
        #expect(await web.text("\(top)/Kits/\(kit.id)/\(Marks.file)") == "{ damaged")
        #expect(await web.asked.allSatisfy { $0.hasPrefix("GET") || $0.hasSuffix("token") })
    }

    @Test func onlyMarksAreEverWritten() async throws {
        let sample = Drive.Item(id: "1", name: "Kick.wav")
        await #expect(throws: Drive.Failure.self) { try await mirror.drive.trashMarks(sample) }
        await #expect(throws: Drive.Failure.self) { try await mirror.drive.updateMarks(sample, Data()) }
    }
}

private extension Folder {
    /// A library on the disk whose kits have marks and no samples.
    static func library(_ kits: [String], marks: String) throws -> URL {
        let library = FileManager.default.temporaryDirectory.appending(path: UUID().uuidString)
        for kit in kits {
            try FileManager.default.createDirectory(at: library.appending(path: kit), withIntermediateDirectories: true)
            try Data(marks.utf8).write(to: library.appending(path: "\(kit)/\(Marks.file)"))
        }
        try KitList(kits: kits.map { .init(folder: $0, pads: [:], spares: nil) }).write(to: library)
        return library
    }
}
