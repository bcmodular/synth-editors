import Foundation

/// A pattern played with a kit, as sound that repeats. Does what render() in apps/tr8s/src/sound/groove.py does; the tests
/// compare the two.
public struct Loop: Sendable {
    /// The first time round, and every time after that: with the sounds that still ring from the end over the start.
    let first: Audio
    let loop: Audio

    static let headroom: Float = 0.5 // pads add up: half level leaves room for several at once
    static let cut = Int(Audio.rate * 0.003) // frames of fade where a sound is cut by its next hit

    init(first: Audio, loop: Audio) {
        self.first = first
        self.loop = loop
    }

    public init(_ pattern: Pattern, _ sounds: [Pad: Audio]) {
        let step = Audio.rate * 60 / pattern.bpm / 4
        let size = Int((step * Double(Pattern.steps)).rounded(.toNearestOrEven))
        var first = Audio(silence: size)
        var tails = Audio(silence: size)
        for pad in Pad.allCases {
            guard let sound = sounds[pad] else { continue }
            for hit in Self.placed(pattern, pad, step: step, size: size) {
                hit.add(sound.left, to: &first.left, over: &tails.left)
                hit.add(sound.right, to: &first.right, over: &tails.right)
            }
        }
        var loop = tails
        loop.mix(first)
        let peak = max(1, first.peak, loop.peak)
        first.scale(1 / peak)
        loop.scale(1 / peak)
        self.init(first: first, loop: loop)
    }

    /// One hit in the loop: where it starts, how long it may sound, and how loud it is.
    private struct Placed {
        let start: Int, room: Int, level: Float

        /// Adds the sound to the loop, and what goes on past its end to the start of `tails`.
        func add(_ sound: [Float], to loop: inout [Float], over tails: inout [Float]) {
            let count = min(sound.count, room)
            let fade = sound.count > room ? min(Loop.cut, count) : 0
            for i in 0..<count {
                let left = count - 1 - i
                let value = sound[i] * level * (left < fade ? Float(left) / Float(Loop.cut - 1) : 1)
                let at = start + i
                if at < loop.count { loop[at] += value } else { tails[at - loop.count] += value }
            }
        }
    }

    private static func placed(_ pattern: Pattern, _ pad: Pad, step: Double, size: Int) -> [Placed] {
        let start = { (hit: Pattern.Hit) in Int((hit.at * step).rounded(.toNearestOrEven)) }
        let hits = pattern.hits(pad)
        let stops = (hits + (pad.chokedBy.map(pattern.hits) ?? [])).map(start)
        return hits.map { hit in
            let at = start(hit)
            // Until the next hit of this pad, or of the one that cuts it; its own comes round after a whole loop.
            let room = stops.map { ($0 - at + size - 1) % size + 1 }.min() ?? size
            return Placed(start: at, room: room, level: hit.level * headroom)
        }
    }
}

extension Audio {
    var peak: Float { max(left.lazy.map(abs).max() ?? 0, right.lazy.map(abs).max() ?? 0) }

    mutating func scale(_ by: Float) {
        for i in left.indices { left[i] *= by }
        for i in right.indices { right[i] *= by }
    }

    mutating func mix(_ other: Audio) {
        for i in left.indices { left[i] += other.left[i] }
        for i in right.indices { right[i] += other.right[i] }
    }
}
