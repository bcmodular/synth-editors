#if os(macOS)
import Foundation
import Testing
@testable import KitCore

/// The TR-8S Kit Loader's phone server itself (tools/pretend_mac.py), with a few made-up kits in a folder of its own.
final class PretendMac {
    let folder: Folder
    let code: String
    let address: URL
    private let process = Process()
    private let commands = Pipe(), answers = Pipe()

    static let kits = ["Dusty/Größe's & 1+1", "Dusty/Tape", "Hard/Line"]

    init() throws {
        folder = try Folder()
        for (i, kit) in Self.kits.enumerated() {
            let sound = [Float](repeating: 0.1, count: 5000 + 1000 * i) // the Mac lists copies of a kit once
            let url = folder.url.appending(path: kit)
            try FileManager.default.createDirectory(at: url, withIntermediateDirectories: true)
            for sample in ["Kick A", "Kick B", "Snare", "Clap", "Rim", "Hat Closed", "Hat Open"] {
                try MadeUpKits.write(sound, to: url.appending(path: "\(sample).wav"))
            }
        }
        let apps = URL(filePath: #filePath).appending(path: "../../../../..").standardized
        process.executableURL = apps.appending(path: "tr8s/.venv/bin/python")
        process.arguments = ["-B", apps.appending(path: "tr8s-ios/tools/pretend_mac.py").path, folder.url.path]
        (process.standardInput, process.standardOutput) = (commands, answers)
        try process.run()
        struct Started: Decodable { let port: Int, code: String }
        let started = try JSONDecoder().decode(Started.self, from: Self.line(answers))
        (code, address) = (started.code, URL(string: "http://localhost:\(started.port)")!)
    }

    deinit { process.terminate() }

    private static func line(_ pipe: Pipe) -> Data {
        var line = Data()
        while let next = try? pipe.fileHandleForReading.read(upToCount: 1), next != Data("\n".utf8) { line += next }
        return line
    }

    @discardableResult
    func tell(_ command: String) -> String {
        commands.fileHandleForWriting.write(Data("\(command)\n".utf8))
        return String(decoding: Self.line(answers), as: UTF8.self)
    }

    private func file(_ kit: String) -> URL { folder.url.appending(path: "\(kit)/\(Marks.file)") }

    /// Marks a kit as the Mac app does.
    func mark(_ kit: String, _ text: String?) throws {
        if let text { try Data(text.utf8).write(to: file(kit)) } else { try FileManager.default.removeItem(at: file(kit)) }
    }

    func marks(_ kit: String) -> Marks { Marks(of: folder.url.appending(path: kit)) }
    func text(_ kit: String) -> String? { try? String(contentsOf: file(kit), encoding: .utf8) }
}

/// The network, which can be cut off.
final class Cable: Web, @unchecked Sendable {
    var isCut = false
    /// The Mac does what it is asked, but the answer is lost.
    var losesAnswers = false
    private(set) var asked: [String] = []
    private let network = Network()

    func send(_ request: URLRequest) async throws -> (Data, Int, String) {
        if isCut { throw URLError(.notConnectedToInternet) }
        asked.append(request.url!.path)
        let answer = try await network.send(request)
        if losesAnswers && request.httpMethod == "POST" { throw URLError(.networkConnectionLost) }
        return answer
    }
}

@MainActor
struct MacTests {
    let mac: PretendMac
    let cable = Cable()
    let phone: Folder
    let mirror: Mirror
    let kit = PretendMac.kits[0], other = PretendMac.kits[1]

    init() async throws {
        mac = try PretendMac()
        phone = try Folder()
        mirror = Mirror(folder: phone.url.appending(path: "Mac"), mac: Self.link(mac, mac.code, cable))
        _ = try await mirror.updateList()
    }

    static func link(_ mac: PretendMac, _ code: String, _ web: Web = Network()) -> MacLink {
        let address = mac.address
        return MacLink(key: PairingKey(code: code)!, web: web) { [address] }
    }

    func kits() throws -> [Kit] { try KitList.read(mirror.folder) }
    func kit(_ id: String) throws -> Kit { try #require(kits().first { $0.id == id }) }

    @discardableResult
    func sync(_ mirror: Mirror? = nil) async throws -> [String: Marks] {
        var changed: [String: Marks] = [:]
        try await (mirror ?? self.mirror).syncMarks(of: kits()) { changed[$0.id] = $1 }
        return changed
    }

    /// As the app does it.
    func mark(_ id: String, _ change: (inout Marks) -> Void) throws {
        let kit = try kit(id)
        var marks = Marks(of: kit.url)
        change(&marks)
        try marks.write(to: kit.url)
        try mirror.changed(kit)
    }

    @Test func onlyThePhoneThatKnowsTheCodeIsLetIn() async throws {
        await #expect(throws: MacLink.Failure.wrongCode) { try await Self.link(mac, "AAAABBBBCCCC").connect() }
        let typed = mac.tell("code") // a new one, for another phone; typed with spaces and in small letters
        try await Self.link(mac, typed.lowercased().enumerated().map { $0 % 4 == 0 ? " \($1)" : "\($1)" }.joined()).connect()
        await #expect(throws: MacLink.Failure.wrongCode) { try await mirror.updateList() } // it took this one's place
        #expect(PairingKey(code: "too short") == nil)
        let key = PairingKey(code: typed)!
        #expect(PairingKey(kept: key.toKeep)?.toKeep == key.toKeep)
    }

    @Test func theListIsTheMacs() async throws {
        #expect(try kits().map(\.id) == PretendMac.kits)
        #expect(try kit(kit).pads[.BD] == "Kick A.wav")
        #expect(try await !mirror.updateList())
        try FileManager.default.removeItem(at: mac.folder.url.appending(path: other))
        mac.tell("scan")
        #expect(try await mirror.updateList())
        #expect(try kits().count == 2)
    }

    @Test func samplesAreCopiedOnce() async throws {
        let kits = try kits()
        #expect(!mirror.has(kits[0]))
        try await mirror.fetch(kits[0])
        #expect(mirror.has(kits[0]))
        let copied = kits[0].url.appending(path: "Kick A.wav"), its = mac.folder.url.appending(path: "\(kits[0].id)/Kick A.wav")
        #expect(try Data(contentsOf: copied) == Data(contentsOf: its))
        let rest = await Mirror.lacking(kits)
        #expect(rest.first?.name != "Kick B.wav" && rest.last?.name == "Kick B.wav") // what is on pads goes first
        try FileManager.default.removeItem(at: mac.folder.url.appending(path: "\(other)/Snare.wav")) // gone meanwhile
        var left: [Int] = []
        try await mirror.copy(rest) { left.append($0) }
        #expect(left.last == 0)
        #expect(await Mirror.lacking(kits).map(\.name) == ["Snare.wav"])
    }

    @Test func marksGoBothWays() async throws {
        try mac.mark(kit, #"{"tags": ["Dry", "Old"], "later": 1}"#)
        #expect(try await sync()[kit]?.tags == ["Dry", "Old"])
        try mark(kit) { $0.tags = ["Dry", "Phone"]; $0.reviewed = true }
        try mark(other) { $0.star(true) }
        try mac.mark(kit, #"{"tags": ["Dry", "Old", "Mac"], "favourite": true, "later": 1}"#)
        #expect(mirror.waiting == 2)
        let both = try await sync()
        #expect(both.keys.sorted() == [kit] && both[kit]?.tags == ["Dry", "Mac", "Phone"])
        #expect(mac.marks(kit) == both[kit] && mac.marks(kit).favourite && mac.marks(kit).reviewed && mac.marks(other).favourite)
        #expect(mac.text(kit)?.contains("later") == true && mirror.waiting == 0)
        try mac.mark(other, nil) // all taken off there
        #expect(try await sync() == [other: Marks()])
        #expect(try await sync().isEmpty)
    }

    @Test func aSyncThatIsCutOffIsDoneAgain() async throws {
        try mark(kit) { $0.tags = ["A"] }
        cable.isCut = true
        await #expect(throws: MacLink.Failure.notFound) { try await sync() }
        (cable.isCut, cable.losesAnswers) = (false, true)
        await #expect(throws: MacLink.Failure.notFound) { try await sync() }
        #expect(mac.marks(kit).tags == ["A"] && mirror.waiting == 1)
        try mark(kit) { $0.tags = ["B"] } // before it is tried again
        cable.losesAnswers = false
        let restarted = Mirror(folder: mirror.folder, mac: Self.link(mac, mac.code, cable))
        try await sync(restarted)
        let copy = try kit(kit).url
        #expect(restarted.waiting == 0 && Marks(of: copy) == mac.marks(kit))
        #expect(mac.marks(kit).tags.contains("B"))
    }

    @Test func aRestartedMacIsFoundAgain() async throws {
        #expect(try await !mirror.updateList())
        mac.tell("restart")
        #expect(try await !mirror.updateList())
    }

    @Test func marksOfAKitThatIsNotThereAnyMoreAreKept() async throws {
        try mark(kit) { $0.star(true) }
        try FileManager.default.moveItem(at: mac.folder.url.appending(path: kit), to: mac.folder.url.appending(path: "Renamed"))
        mac.tell("scan")
        _ = try await mirror.updateList()
        try await sync()
        #expect(mirror.missing == [kit] && mirror.waiting == 1)
        #expect(Marks(of: mirror.folder.appending(path: kit)).favourite)
    }

    @Test func aDamagedFileOnTheMacIsLeftAlone() async throws {
        try mac.mark(kit, "{ half")
        try mark(kit) { $0.star(true) }
        try mark(other) { $0.star(true) }
        await #expect(throws: MacLink.Failure.self) { try await sync() }
        #expect(mac.text(kit) == "{ half" && mac.marks(other).favourite && mirror.waiting == 1)
    }

    @Test func disconnectingInTheMiddleLeavesNothingBehind() async throws {
        try mark(kit) { $0.star(true) }
        let sync = Task { try await sync() }
        await Task.yield()
        mirror.close()
        await #expect(throws: CancellationError.self) { try await sync.value }
        #expect(!FileManager.default.fileExists(atPath: mirror.folder.path))
    }
}
#endif
