import Foundation

/// A two-bar drum loop. The patterns come from the TR-8S Kit Loader (tools/make_data.py writes patterns.json).
public struct Pattern: Codable, Sendable, Identifiable, Hashable {
    static let steps = 32 // two bars of 16ths
    static let levels: [Character: Float] = ["X": 1, "x": 0.7, "o": 0.35] // accent, normal, ghost; others are rests

    public let name: String
    public let bpm: Double
    /// How late every second 16th is, in 16ths.
    let swing: Double
    let pads: [Pad: String]

    public var id: String { name }

    public static let all: [Pattern] = {
        // Part of the app: without them it can't do anything.
        let url = Bundle.module.url(forResource: "patterns", withExtension: "json")!
        return try! JSONDecoder().decode([Pattern].self, from: Data(contentsOf: url))
    }()

    struct Hit {
        /// In steps from the start of the loop, swing included.
        let at: Double
        let level: Float
    }

    func hits(_ pad: Pad) -> [Hit] {
        (pads[pad] ?? "").enumerated().compactMap { step, mark in
            Self.levels[mark].map { Hit(at: Double(step) + (step % 2 == 1 ? swing : 0), level: $0) }
        }
    }

    /// The pads hit in the last `window` seconds before a moment: `ago` seconds before this place in the loop (0 to 1).
    public func struck(at place: Double, ago: Double = 0, within window: Double) -> Set<Pad> {
        let steps = Double(Self.steps)
        let perSecond = bpm / 60 * 4
        let now = place * steps - ago * perSecond
        return Set(Pad.allCases.filter { pad in
            hits(pad).contains { hit in
                let since = (now - hit.at).truncatingRemainder(dividingBy: steps)
                return (since < 0 ? since + steps : since) < window * perSecond
            }
        })
    }
}
