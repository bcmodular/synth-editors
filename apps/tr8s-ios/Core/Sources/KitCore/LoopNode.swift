import AVFoundation

public extension Audio {
    /// As an audio engine's player takes it.
    func buffer() -> AVAudioPCMBuffer? {
        guard let buffer = AVAudioPCMBuffer(pcmFormat: Self.format, frameCapacity: AVAudioFrameCount(frames)),
              let channels = buffer.floatChannelData else { return nil }
        for (i, samples) in [left, right].enumerated() { channels[i].update(from: samples, count: frames) }
        buffer.frameLength = buffer.frameCapacity
        return buffer
    }
}

public extension LoopSource {
    /// What an audio engine plays this through. Made here, outside any actor: the engine calls it on its audio thread.
    func node() -> AVAudioSourceNode {
        AVAudioSourceNode(format: Audio.format) { _, _, _, buffers in
            let channels = UnsafeMutableAudioBufferListPointer(buffers)
            self.fill(UnsafeMutableBufferPointer(channels[0]), UnsafeMutableBufferPointer(channels[1]))
            return noErr
        }
    }
}
