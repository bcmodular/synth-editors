import AVFoundation
import Foundation
import Testing
@testable import KitCore

/// A folder that is gone again after the test.
final class Folder {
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
    @Test func aFavouriteIsKeptInTheFolderAndLeavesNoFileBehind() throws {
        let kit = try Folder()
        #expect(!Marks.isFavourite(kit.url))
        try Marks.setFavourite(true, in: kit.url)
        #expect(Marks.isFavourite(kit.url))
        #expect(try kit.content() == ["favourite": true])
        try Marks.setFavourite(false, in: kit.url)
        #expect(!FileManager.default.fileExists(atPath: kit.marks.path))
        try Marks.setFavourite(false, in: kit.url) // nothing to remove
    }

    @Test func everythingElseInTheFileStays() throws {
        let kit = try Folder()
        try kit.put(#"{"tags": ["Clean", "Größer"], "later": {"a": 1}, "hidden": true}"#)
        try Marks.setFavourite(true, in: kit.url) // which a hidden kit can't be
        #expect(try kit.content() == ["tags": ["Clean", "Größer"], "later": ["a": 1], "favourite": true])
        try Marks.setFavourite(false, in: kit.url)
        #expect(try kit.content() == ["tags": ["Clean", "Größer"], "later": ["a": 1]])
    }

    @Test(arguments: ["{ not json", "[1, 2]"])
    func aDamagedFileIsLeftAlone(_ text: String) throws {
        let kit = try Folder()
        try kit.put(text)
        #expect(!Marks.isFavourite(kit.url))
        #expect(throws: Marks.NotMarks.self) { try Marks.setFavourite(true, in: kit.url) }
        #expect(try String(contentsOf: kit.marks, encoding: .utf8) == text)
    }
}

struct KitTests {
    @Test func theMadeUpKitsAreReadLikeRealOnes() async throws {
        let library = try Folder()
        try await MadeUpKits.write(to: library.url)
        let kits = try KitList.read(library.url)
        #expect(kits.count == MadeUpKits.recipes.count)
        #expect(Set(kits.map(\.id)).count == kits.count)
        #expect(kits[0].name == "Deep Eight" && kits[0].group == "Drum machines")
        for kit in kits {
            let sounds = kit.load()
            for pad in Pad.allCases {
                let sound = try #require(sounds[pad])
                #expect(sound.peak > 0.8 && sound.peak < 0.95, "\(kit.name) \(pad)")
                #expect(sound.frames > 1000)
            }
        }
    }

    @Test func theyAreWrittenOnce() async throws {
        let library = try Folder()
        try await MadeUpKits.write(to: library.url)
        let kit = try KitList.read(library.url)[0]
        try Marks.setFavourite(true, in: kit.url)
        try FileManager.default.removeItem(at: kit.url.appending(path: "Kick.wav"))
        try await MadeUpKits.write(to: library.url)
        #expect(Marks.isFavourite(kit.url))
        #expect(Set(Pad.allCases).subtracting(kit.load().keys) == [.BD]) // the rest still plays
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
