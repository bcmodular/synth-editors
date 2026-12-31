import AVFoundation

/// Stereo sound at 44.1 kHz.
public struct Audio: Sendable, Equatable {
    public static let rate = 44100.0

    var left: [Float]
    var right: [Float]

    var frames: Int { left.count }

    init(left: [Float], right: [Float]) {
        self.left = left
        self.right = right
    }

    init(silence frames: Int) {
        self.init(left: .init(repeating: 0, count: frames), right: .init(repeating: 0, count: frames))
    }

    public static let format = AVAudioFormat(standardFormatWithSampleRate: rate, channels: 2)!

    struct Unreadable: Error {}

    /// A sample file, of any rate and with one or two channels.
    init(file url: URL) throws {
        let file = try AVAudioFile(forReading: url)
        guard file.length > 0,
              let read = AVAudioPCMBuffer(pcmFormat: file.processingFormat, frameCapacity: AVAudioFrameCount(file.length))
        else { throw Unreadable() }
        try file.read(into: read)
        let buffer = read.format.sampleRate == Self.rate ? read : try Self.resampled(read)
        guard let channels = buffer.floatChannelData else { throw Unreadable() }
        let channel = { Array(UnsafeBufferPointer(start: channels[$0], count: Int(buffer.frameLength))) }
        let left = channel(0)
        self.init(left: left, right: buffer.format.channelCount > 1 ? channel(1) : left)
    }

    private static func resampled(_ read: AVAudioPCMBuffer) throws -> AVAudioPCMBuffer {
        let from = read.format
        let room = AVAudioFrameCount(Double(read.frameLength) * rate / from.sampleRate) + 1024
        guard let to = AVAudioFormat(standardFormatWithSampleRate: rate, channels: from.channelCount),
              let converter = AVAudioConverter(from: from, to: to),
              let out = AVAudioPCMBuffer(pcmFormat: to, frameCapacity: room)
        else { throw Unreadable() }
        nonisolated(unsafe) var rest: AVAudioPCMBuffer? = read // convert calls the block before it returns, on this thread
        var problem: NSError?
        converter.convert(to: out, error: &problem) { _, status in
            defer { rest = nil }
            status.pointee = rest == nil ? .endOfStream : .haveData
            return rest
        }
        if let problem { throw problem }
        return out
    }
}
