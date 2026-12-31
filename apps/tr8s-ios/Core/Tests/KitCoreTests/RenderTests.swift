import Foundation
import Testing
@testable import KitCore

/// How apps/tr8s renders each pattern with the same made-up sounds (tools/make_data.py).
struct Rendered: Codable, CustomTestStringConvertible {
    let name: String
    let frames: Int
    let first: [Double]
    let loop: [Double]

    var testDescription: String { name }

    static let all: [Rendered] = {
        let url = Bundle.module.url(forResource: "rendered", withExtension: "json")!
        return try! JSONDecoder().decode([Rendered].self, from: Data(contentsOf: url))
    }()
}

struct RenderTests {
    /// The same as test_sound in tools/make_data.py.
    static let sounds = Dictionary(uniqueKeysWithValues: Pad.allCases.enumerated().map { i, pad in
        let n = Double(i)
        let wave = (0..<(9000 + 17000 * i)).map { t in
            Float(sin(Double(t) * (0.02 + 0.01 * n)) * exp(-Double(t) / (4000 + 6000 * n)))
        }
        return (pad, Audio(left: wave, right: wave.map { $0 * 0.5 }))
    })

    /// The loudness of each of 32 parts; when they can't be equally long, the first ones are a frame longer.
    func loudness(_ audio: Audio) -> [Double] {
        var at = 0
        return (0..<32).map { part in
            let size = audio.frames / 32 + (part < audio.frames % 32 ? 1 : 0)
            defer { at += size }
            let sum = (at..<at + size).reduce(0.0) { sum, i in
                sum + pow(Double(audio.left[i]), 2) + pow(Double(audio.right[i]), 2)
            }
            return (sum / Double(size * 2)).squareRoot()
        }
    }

    @Test(arguments: Rendered.all)
    func soundsAsOnTheMac(_ mac: Rendered) throws {
        let pattern = try #require(Pattern.all.first { $0.name == mac.name })
        let loop = Loop(pattern, Self.sounds)
        #expect(loop.loop.frames == mac.frames)
        for (here, there) in [(loop.first, mac.first), (loop.loop, mac.loop)] {
            #expect(zip(loudness(here), there).allSatisfy { abs($0 - $1) < 0.0002 })
        }
    }
}
