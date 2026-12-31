import AVFoundation
import Foundation
import Testing
@testable import KitCore

/// A folder that is gone again after the test.
final class Folder: Sendable {
    let url = FileManager.default.temporaryDirectory.appending(path: "KitCoreTests-\(UUID().uuidString)")

    init() throws { try FileManager.default.createDirectory(at: url, withIntermediateDirectories: true) }

    deinit { try? FileManager.default.removeItem(at: url) }

    var marks: URL { url.appending(path: Marks.file) }

    func put(_ text: String) throws { try Data(text.utf8).write(to: marks) }

    func content() throws -> NSDictionary {
        try #require(JSONSerialization.jsonObject(with: Data(contentsOf: marks)) as? NSDictionary)
    }
}

struct MarksTests {
    @Test func theyAreKeptInTheFolderAndLeaveNoFileBehind() throws {
        let kit = try Folder()
        var marks = Marks(of: kit.url)
        #expect(marks == Marks())
        marks.star(true)
        marks.reviewed = true
        marks.tags = ["Clean", "Größer"]
        try marks.write(to: kit.url)
        #expect(Marks(of: kit.url) == marks)
        #expect(try kit.content() == ["favourite": true, "reviewed": true, "tags": ["Clean", "Größer"]])
        try Marks().write(to: kit.url)
        #expect(!FileManager.default.fileExists(atPath: kit.marks.path))
        try Marks().write(to: kit.url) // nothing to remove
    }

    @Test func aKitIsAFavouriteOrHiddenNotBoth() throws {
        var marks = Marks()
        marks.star(true)
        marks.hide(true)
        #expect(marks.hidden && !marks.favourite)
        marks.star(true)
        #expect(marks.favourite && !marks.hidden)
        let kit = try Folder()
        try kit.put(#"{"hidden": true, "favourite": true}"#)
        #expect(Marks(of: kit.url) == marks)
    }

    @Test func everythingElseInTheFileStays() throws {
        let kit = try Folder()
        try kit.put(#"{"tags": ["Clean", 3, " ", "Clean"], "later": {"a": 1}, "reviewed": 1.5}"#)
        var marks = Marks(of: kit.url)
        #expect(marks.tags == ["Clean"] && !marks.reviewed)
        marks.hide(true)
        try marks.write(to: kit.url)
        #expect(try kit.content() == ["tags": ["Clean"], "later": ["a": 1], "hidden": true])
    }

    @Test(arguments: ["{ not json", "[1, 2]"])
    func aDamagedFileIsLeftAlone(_ text: String) throws {
        let kit = try Folder()
        try kit.put(text)
        #expect(Marks(of: kit.url) == Marks())
        #expect(throws: Marks.NotMarks.self) { try Marks().write(to: kit.url) }
        #expect(try String(contentsOf: kit.marks, encoding: .utf8) == text)
    }
}

struct FilterTests {
    @Test func reviewedAndHiddenKitsAreLeftOutUntilAskedFor() {
        var reviewed = Marks(), hidden = Marks()
        reviewed.reviewed = true
        hidden.hide(true)
        var filter = KitFilter()
        #expect(filter.shows(Marks()) && !filter.shows(reviewed) && !filter.shows(hidden))
        filter.showsReviewed = true
        #expect(filter.shows(reviewed) && !filter.shows(hidden))
        filter.showsHidden = true
        #expect(filter.shows(hidden))
    }

    @Test func favouritesWithAnyOfTheTags() {
        var kit = Marks()
        kit.tags = ["Clean", "Dry"]
        var filter = KitFilter()
        filter.tags = ["Dry", "Loud"]
        #expect(filter.shows(kit) && !filter.shows(Marks()))
        filter.favouritesOnly = true
        #expect(!filter.shows(kit))
        kit.star(true)
        #expect(filter.shows(kit))
    }
}

struct ShuffleTests {
    let kit = Kit(id: "a", url: URL(filePath: "/a"), pads: [.LT: "Tom 1", .MT: "Tom 2", .BD: "Kick"],
                  spares: [.LT: ["Tom 0", "Tom 3"], .MT: ["Tom 0", "Tom 3"]])

    @Test func everySampleComesByAndThenItsOwnAgain() {
        var kit = kit
        let seen = (0..<3).map { _ in kit.shuffle(.LT); return kit.pads[.LT] }
        #expect(seen == ["Tom 3", "Tom 0", "Tom 1"])
        #expect(!kit.isShuffled)
    }

    @Test func aSampleOnAnotherPadIsNotOffered() {
        var kit = kit
        kit.shuffle(.LT) // Tom 3
        kit.shuffle(.MT)
        #expect(kit.pads[.MT] == "Tom 0")
        #expect(kit.isShuffled)
        kit.unshuffle()
        #expect(kit == self.kit)
    }

    @Test func itStaysInTheFolder() throws {
        let folder = try Folder()
        try folder.put(#"{"reviewed": true, "pads": {"BD": "Kick", "MT": "gone", "LT": 3}}"#)
        var marks = Marks(of: folder.url)
        var kit = kit
        kit.restore(marks)
        #expect(kit == self.kit) // nothing of that is another sample of the kit
        kit.shuffle(.LT)
        kit.note(.LT, in: &marks)
        try marks.write(to: folder.url)
        #expect(try folder.content() == ["reviewed": true, "pads": ["BD": "Kick", "MT": "gone", "LT": "Tom 3"]])
        var again = self.kit
        again.restore(Marks(of: folder.url))
        #expect(again == kit && again.isShuffled)
        kit.unshuffle()
        kit.note(.LT, in: &marks)
        #expect(marks.pads["LT"] == nil)
        marks.forgetShuffle()
        try marks.write(to: folder.url)
        #expect(try folder.content() == ["reviewed": true])
    }

    @Test func aPadWithoutSparesStays() {
        var kit = kit
        #expect(kit.another(for: .BD) == nil && kit.another(for: .SD) == nil)
        kit.shuffle(.BD)
        #expect(kit == self.kit)
    }
}

struct KitTests {
    /// The made-up kits, written once and copied for each test.
    private static let made = Task {
        let library = try Folder()
        try await MadeUpKits.write(to: library.url)
        return library
    }

    func library() async throws -> Folder {
        let library = try Folder()
        try FileManager.default.removeItem(at: library.url)
        try FileManager.default.copyItem(at: await Self.made.value.url, to: library.url)
        return library
    }

    @Test func theMadeUpKitsAreReadLikeRealOnes() async throws {
        let library = try await library()
        let kits = try KitList.read(library.url)
        #expect(kits.count == MadeUpKits.recipes.count)
        #expect(Set(kits.map(\.id)).count == kits.count)
        #expect(kits[0].name == "Deep Eight" && kits[0].group == "Drum machines")
        for kit in kits {
            let sounds = kit.load()
            for pad in Pad.allCases {
                let sound = try #require(kit.sample(on: pad).flatMap { sounds[$0] })
                #expect(sound.peak > 0.8 && sound.peak < 0.95, "\(kit.name) \(pad)")
                #expect(sound.frames > 1000)
            }
            #expect(kit.another(for: .BD) == "Kick 2.wav" && kit.another(for: .CC) == nil)
        }
    }

    @Test func theyAreWrittenOnce() async throws {
        let library = try await library()
        let kit = try KitList.read(library.url)[0]
        var marks = Marks()
        marks.star(true)
        try marks.write(to: kit.url)
        try FileManager.default.removeItem(at: kit.url.appending(path: "Kick.wav"))
        try await MadeUpKits.write(to: library.url)
        #expect(Marks(of: kit.url) == marks)
        #expect(Set(kit.load().keys) == Set(Pad.allCases.filter { $0 != .BD }.compactMap(kit.sample))) // the rest still plays
    }

    @Test func aShuffledPadBringsItsSample() async throws {
        let library = try await library()
        var kit = try KitList.read(library.url)[0]
        let before = kit.load()
        for extra in MadeUpKits.extras {
            kit.unshuffle()
            while let pad = extra.pads.first, kit.pads[pad] != extra.file { kit.shuffle(pad) }
            let now = kit.load(before)
            #expect(now.count == 11 && Set(now.keys).subtracting(before.keys).count == 1, "\(extra.file)")
        }
        let snare = try #require(kit.sample(on: .SD).flatMap { before[$0] })
        #expect(try #require(snare.buffer()).frameLength == AVAudioFrameCount(snare.frames))
    }

    @Test func samplesOfAnyRateComeOutAt44100() throws {
        let folder = try Folder()
        let url = folder.url.appending(path: "a.wav")
        let settings: [String: Any] = [AVFormatIDKey: kAudioFormatLinearPCM, AVSampleRateKey: 48000,
                                       AVNumberOfChannelsKey: 2, AVLinearPCMBitDepthKey: 24]
        do { // the file is complete once it is let go of
            let file = try AVAudioFile(forWriting: url, settings: settings)
            let buffer = try #require(AVAudioPCMBuffer(pcmFormat: file.processingFormat, frameCapacity: 48000))
            buffer.frameLength = 48000
            for i in 0..<48000 {
                buffer.floatChannelData![0][i] = Float(sin(2 * .pi * 441 * Double(i) / 48000)) * 0.5
                buffer.floatChannelData![1][i] = 0
            }
            try file.write(from: buffer)
        }
        let audio = try Audio(file: url)
        #expect(abs(audio.frames - 44100) < 50)
        #expect(abs(audio.left[22050..<22150].max()! - 0.5) < 0.01) // a whole wave is 100 frames now
        #expect(audio.right.allSatisfy { $0 == 0 })
    }
}
