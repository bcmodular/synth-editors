import Testing
@testable import KitCore

struct LoopSourceTests {
    /// The first time round 1, 2, 3...; after that 100 more. Right is minus left.
    func loop(_ frames: Int, plus: Float = 0) -> Loop {
        let first = (0..<frames).map { Float($0 + 1) + plus }
        let later = first.map { $0 + 100 }
        return Loop(first: Audio(left: first, right: first.map(-)), loop: Audio(left: later, right: later.map(-)))
    }

    func next(_ source: LoopSource, _ frames: Int) -> [Float] {
        var left = [Float](repeating: 9, count: frames), right = left
        left.withUnsafeMutableBufferPointer { l in right.withUnsafeMutableBufferPointer { r in source.fill(l, r) } }
        #expect(right == left.map(-))
        return left
    }

    @Test func repeatsWithTheTailsFromTheSecondTimeOn() {
        let source = LoopSource()
        #expect(next(source, 3) == [0, 0, 0]) // nothing to play yet
        source.set(loop(4))
        #expect(next(source, 3) == [1, 2, 3])
        #expect(source.place == 0.75)
        #expect(next(source, 6) == [4, 101, 102, 103, 104, 101])
    }

    @Test func aNewLoopComesInAtTheSamePlace() {
        let source = LoopSource()
        source.set(loop(100))
        _ = next(source, 50)
        source.set(loop(200, plus: 1000)) // half as fast: halfway is frame 100
        let mixed = next(source, 10)
        #expect(mixed[0] > 51 && mixed[0] < 1101)
        #expect(mixed[9] == 1110) // all of the new one at the end of the block
        #expect(next(source, 1) == [1111])
    }

    @Test func fadesOutAndStaysSilentUntilTheNextStart() {
        let source = LoopSource()
        source.set(loop(100))
        _ = next(source, 10)
        source.stop()
        let last = next(source, 10)
        #expect(last[0] > 0 && last[9] == 0)
        #expect(next(source, 5) == [0, 0, 0, 0, 0])
        source.set(loop(100))
        #expect(next(source, 2) == [0, 0]) // only a start does it
        source.start(loop(100))
        #expect(next(source, 2) == [1, 2])
    }

    @Test func aStartGoesBackToTheBeginning() {
        let source = LoopSource()
        source.start(loop(100))
        _ = next(source, 50)
        source.start(loop(100, plus: 1000)) // while it plays: the old one fades out under it
        #expect(next(source, 10)[9] == 1010)
        source.stop()
        source.start(loop(100)) // before the stop was heard
        _ = next(source, 10)
        #expect(next(source, 1) == [11])
    }

    @Test func theLatestOfSeveralNewLoopsPlays() {
        let source = LoopSource()
        for plus in [0, 1000, 2000] { source.set(loop(10, plus: Float(plus))) }
        #expect(next(source, 1) == [2001])
        for plus in [3000, 4000] { source.set(loop(10, plus: Float(plus))) }
        _ = next(source, 1)
        #expect(next(source, 1) == [4003])
    }
}
