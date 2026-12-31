import AVFoundation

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
