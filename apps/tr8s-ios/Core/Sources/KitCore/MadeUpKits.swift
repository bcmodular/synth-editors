import AVFoundation

/// Kits to try the app with, worked out here from sines and noise: nobody's samples. They are written as ordinary kit
/// folders, so the app reads them the way it would read real ones.
public enum MadeUpKits {
    /// What sets one kit apart from another.
    struct Recipe: Sendable {
        let folder: String
        var pitch = 1.0 // of everything
        var length = 1.0
        var drive = 1.0 // how hard it is pushed into distortion
        var noise = 0.5 // how much of the snare is noise
        var metal = 1.0 // pitch of the hats and cymbals
    }

    static let recipes = [
        Recipe(folder: "Drum machines/Deep Eight", pitch: 0.8, length: 1.9, drive: 1.1, noise: 0.4),
        Recipe(folder: "Drum machines/Tight Nine", pitch: 1.1, length: 0.8, drive: 1.8, noise: 0.6, metal: 1.2),
        Recipe(folder: "Drum machines/Small Box", pitch: 1.5, length: 0.5, noise: 0.3, metal: 1.5),
        Recipe(folder: "Drum machines/Long Tail", pitch: 0.7, length: 2.6, drive: 1.3, metal: 0.8),
        Recipe(folder: "Dusty/Warm Tape", pitch: 0.9, drive: 2.6, metal: 0.6),
        Recipe(folder: "Dusty/Worn Vinyl", length: 0.7, drive: 3.4, noise: 0.8, metal: 0.5),
        Recipe(folder: "Dusty/Back Room", pitch: 0.95, length: 1.3, drive: 2, noise: 0.7, metal: 0.7),
        Recipe(folder: "Hard/Red Line", length: 1.1, drive: 7, noise: 0.7),
        Recipe(folder: "Hard/Steel Yard", pitch: 1.25, length: 0.9, drive: 5, noise: 0.5, metal: 1.8),
        Recipe(folder: "Hard/Short Fuse", pitch: 1.4, length: 0.4, drive: 9, noise: 0.9, metal: 1.4),
    ]

    static let files: [Pad: String] = [
        .BD: "Kick.wav", .SD: "Snare.wav", .LT: "Tom Low.wav", .MT: "Tom Mid.wav", .HT: "Tom High.wav", .RS: "Rim.wav",
        .HC: "Clap.wav", .CH: "Hat Closed.wav", .OH: "Hat Open.wav", .CC: "Crash.wav", .RC: "Ride.wav",
    ]

    /// The samples that are on no pad, for Shuffle: the pads they suit, the sound they are made as, and how much higher.
    static let extras: [(file: String, pads: [Pad], as: Pad, pitch: Double)] = [
        ("Kick 2.wav", [.BD], .BD, 1.3), ("Kick 3.wav", [.BD], .BD, 0.75), ("Snare 2.wav", [.SD], .SD, 1.35),
        ("Hat Closed 2.wav", [.CH], .CH, 1.5), ("Tom 4.wav", [.LT, .MT, .HT], .MT, 1.8),
    ]

    static let spares: [Pad: [String]] = extras.reduce(into: [:]) { spares, extra in
        for pad in extra.pads { spares[pad, default: []].append(extra.file) }
    }

    /// Writes the kits into this folder, unless they are there. kits.json goes last: with it, all of them are.
    public static func write(to library: URL) async throws {
        guard !FileManager.default.fileExists(atPath: library.appending(path: KitList.file).path) else { return }
        try await withThrowingTaskGroup(of: Void.self) { group in
            for recipe in recipes {
                group.addTask { try write(recipe, to: library.appending(path: recipe.folder)) }
            }
            try await group.waitForAll()
        }
        try KitList(kits: recipes.map { .init(folder: $0.folder, pads: files, spares: spares) }).write(to: library)
    }

    private static func write(_ recipe: Recipe, to folder: URL) throws {
        try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        for (pad, file) in files {
            try write(recipe.sound(pad), to: folder.appending(path: file))
        }
        for extra in extras {
            var other = recipe
            other.pitch *= extra.pitch
            other.metal *= extra.pitch
            try write(other.sound(extra.as), to: folder.appending(path: extra.file))
        }
    }

    /// A 16-bit mono WAV, like most sample packs have.
    static func write(_ sound: [Float], to url: URL) throws {
        let settings: [String: Any] = [AVFormatIDKey: kAudioFormatLinearPCM, AVSampleRateKey: Audio.rate,
                                       AVNumberOfChannelsKey: 1, AVLinearPCMBitDepthKey: 16]
        let file = try AVAudioFile(forWriting: url, settings: settings)
        guard let buffer = AVAudioPCMBuffer(pcmFormat: file.processingFormat, frameCapacity: AVAudioFrameCount(sound.count)),
              let channel = buffer.floatChannelData?[0] else { throw Audio.Unreadable() }
        for (i, value) in sound.enumerated() { channel[i] = value }
        buffer.frameLength = buffer.frameCapacity
        try file.write(from: buffer)
    }
}

extension MadeUpKits.Recipe {
    /// Tone and noise that die away.
    private struct Voice: Sendable {
        var hz = 0.0
        var bend = 0.0 // how much higher it starts, in times its pitch
        var seconds = 0.2
        var noise = 0.0 // 0: only tone; 1: only noise
        var metal = false // a clang of six squares instead of a sine
        var claps = 1 // how many bursts it starts with
    }

    /// The snare's noise is the recipe's.
    private static let voices: [Pad: Voice] = [
        .BD: Voice(hz: 50, bend: 4, seconds: 0.35, noise: 0.03),
        .SD: Voice(hz: 185, bend: 0.6, seconds: 0.18),
        .LT: Voice(hz: 90, bend: 0.7, seconds: 0.3, noise: 0.05),
        .MT: Voice(hz: 130, bend: 0.7, seconds: 0.26, noise: 0.05),
        .HT: Voice(hz: 180, bend: 0.7, seconds: 0.22, noise: 0.05),
        .RS: Voice(hz: 820, bend: 0.2, seconds: 0.035, noise: 0.2),
        .HC: Voice(seconds: 0.16, noise: 1, claps: 3),
        .CH: Voice(hz: 540, seconds: 0.045, noise: 0.5, metal: true),
        .OH: Voice(hz: 540, seconds: 0.28, noise: 0.5, metal: true),
        .CC: Voice(hz: 430, seconds: 0.9, noise: 0.7, metal: true),
        .RC: Voice(hz: 610, seconds: 0.5, noise: 0.25, metal: true),
    ]

    /// The pad's sound: the same every time it is worked out.
    func sound(_ pad: Pad) -> [Float] {
        var voice = Self.voices[pad] ?? Voice()
        if pad == .SD { voice.noise = noise }
        let decay = voice.seconds * length
        let count = Int(Audio.rate * decay * 3)
        var noise = Noise(seed: UInt64(pad.rawValue.utf8.reduce(7) { $0 * 31 + Int($1) }))
        var phase = 0.0
        var before = 0.0
        let raw = (0..<count).map { i -> Double in
            let t = Double(i) / Audio.rate
            phase += voice.hz * (voice.metal ? metal : pitch) * (1 + voice.bend * exp(-t * 40)) / Audio.rate
            let hiss = noise.next()
            // Hats and cymbals only have the top of the noise.
            let air = voice.metal ? (hiss - before) * 0.6 : hiss
            before = hiss
            let tone = voice.metal ? clang(phase) : sin(2 * .pi * phase)
            let mixed = tone * (1 - voice.noise) + air * voice.noise
            return tanh(mixed * swell(t, voice, decay) * drive)
        }
        let peak = raw.lazy.map(abs).max() ?? 1
        let fade = 200 // frames: it ends in silence, without a click
        return raw.enumerated().map { i, value in
            Float(value / max(peak, 0.001) * 0.9 * min(1, Double(count - 1 - i) / Double(fade)))
        }
    }

    /// The loudness at this time: it dies away, for a clap after a few short bursts.
    private func swell(_ t: Double, _ voice: Voice, _ decay: Double) -> Double {
        let gap = 0.011
        let last = Double(voice.claps - 1) * gap
        return t < last ? exp(-t.truncatingRemainder(dividingBy: gap) * 250) : exp(-(t - last) * 3 / decay)
    }

    private func clang(_ phase: Double) -> Double {
        [1, 1.342, 1.2312, 1.6532, 1.9523, 2.1523].reduce(0) { sum, ratio in
            sum + ((phase * ratio * 8).truncatingRemainder(dividingBy: 1) < 0.5 ? 1 : -1)
        } / 6
    }
}

/// White noise that is the same every time.
private struct Noise {
    private var state: UInt64

    init(seed: UInt64) { state = seed }

    mutating func next() -> Double {
        state ^= state << 13
        state ^= state >> 7
        state ^= state << 17
        return Double(state % 2_000_001) / 1_000_000 - 1
    }
}
