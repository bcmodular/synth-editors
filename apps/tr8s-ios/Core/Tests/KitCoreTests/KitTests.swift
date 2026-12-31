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

struct ShuffleTests {
    let kit = Kit(id: "a", url: URL(filePath: "/a"), pads: [.LT: "Tom 1", .MT: "Tom 2", .BD: "Kick"],
                  spares: [.LT: ["Tom 0", "Tom 3"], .MT: ["Tom 0", "Tom 3"]])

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
}

struct KitTests {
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
