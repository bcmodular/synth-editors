import os

/// Hands out a loop block by block, for the audio thread. A new loop comes in at the same place in the bar, so kits and
/// patterns can be changed while they play.
///
/// The audio thread calls `fill`, everything else is for the main thread. `fill` never waits for a lock, and never frees a loop:
/// one that is done goes back into `box`, where the main thread's next call drops it.
public final class LoopSource: @unchecked Sendable {
    private struct Box {
        var next: Loop? // to play from now on
        var done: [Loop] = [] // no longer played; room is kept for one, so adding it takes no memory
        var restart = false // `next` starts at its beginning
        var stop = false
        var place = 0.0
    }

    private let box = OSAllocatedUnfairLock(initialState: Box())

    // Only the audio thread uses these, from start to stop.
    private var now: Loop?
    private var position = 0 // in frames, from the first start
    private var silent = false // stopped

    public init() {}

    /// Play this from its beginning.
    public func start(_ loop: Loop) { hand(loop, restart: true) }

    /// Play this from now on, from the same place in the bar.
    public func set(_ loop: Loop) { hand(loop, restart: false) }

    private func hand(_ loop: Loop, restart: Bool) {
        box.withLock { box in
            box.done = []
            box.done.reserveCapacity(1)
            box.next = loop
            if restart {
                box.restart = true
                box.stop = false
            }
        }
    }

    /// Fade out over one block.
    public func stop() {
        box.withLock { $0.stop = true }
    }

    /// How far round the loop the last block was, 0 to 1.
    public var place: Double { box.withLock { $0.place } }

    /// Writes the next block to both channels.
    public func fill(_ left: UnsafeMutableBufferPointer<Float>, _ right: UnsafeMutableBufferPointer<Float>) {
        var old: Loop?
        var stop = false
        var restart = false
        // Without the lock (rare) this block carries on as before, and the next one sees the change.
        box.withLockIfAvailableUnchecked { box in
            stop = box.stop
            if let next = box.next, box.done.isEmpty {
                old = now
                now = next
                box.next = nil
                restart = box.restart
                box.restart = false
                if let old { box.done.append(old) }
            }
        }
        left.update(repeating: 0)
        right.update(repeating: 0)
        if let old, !silent { old.add(from: position, to: left, right, gain: (1, 0)) }
        if restart {
            position = 0
            silent = false
        } else if let old, let now {
            position = Int((Double(position) / Double(old.loop.frames) * Double(now.loop.frames)).rounded())
        }
        guard let now, !silent else { return }
        now.add(from: position, to: left, right, gain: (old == nil || restart ? 1 : 0, 1))
        position += left.count
        if stop { fadeOut(left, right) }
        let place = Double(position % now.loop.frames) / Double(now.loop.frames)
        box.withLockIfAvailable { $0.place = place }
    }

    private func fadeOut(_ left: UnsafeMutableBufferPointer<Float>, _ right: UnsafeMutableBufferPointer<Float>) {
        for i in left.indices {
            let gain = 1 - Float(i + 1) / Float(left.count)
            left[i] *= gain
            right[i] *= gain
        }
        silent = true
    }
}

private extension Loop {
    /// Adds this loop from a place on, with a gain that goes from the first value to the second.
    func add(from start: Int, to left: UnsafeMutableBufferPointer<Float>, _ right: UnsafeMutableBufferPointer<Float>,
             gain: (Float, Float)) {
        let size = loop.frames
        for i in left.indices {
            let at = start + i
            let level = gain.0 + (gain.1 - gain.0) * Float(i + 1) / Float(left.count)
            left[i] += (at < size ? first.left[at] : loop.left[at % size]) * level
            right[i] += (at < size ? first.right[at] : loop.right[at % size]) * level
        }
    }
}
