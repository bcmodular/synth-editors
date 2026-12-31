import AVFoundation
import KitCore
import Observation

/// Plays a pattern with a kit, over and over, and single pads. Another kit, pattern or sample comes in at the same place in the bar.
@Observable
final class Player {
    private(set) var isPlaying = false
    private(set) var pattern = Pattern.all[0]
    /// Pads of the kit whose sample can't be read.
    private(set) var missing: Set<Pad> = []
    /// Pads that patterns leave out, until another kit comes or this one is left. Never saved.
    private(set) var muted: Set<Pad> = []
    var problem: String?

    private var kit: Kit?
    @ObservationIgnored private var loaded: (kit: Kit, sounds: [URL: Audio])?
    /// What is heard now, from the pattern.
    @ObservationIgnored private var heard: (kit: Kit, pattern: Pattern)?
    /// A pad that was pressed before its sample was read.
    @ObservationIgnored private var wanted: Pad?
    @ObservationIgnored private var preparing: Task<Void, Never>?
    @ObservationIgnored private var resting: Task<Void, Never>?
    @ObservationIgnored private let engine = AVAudioEngine()
    @ObservationIgnored private let source = LoopSource()
    @ObservationIgnored private let hits = Dictionary(uniqueKeysWithValues: Pad.allCases.map { ($0, AVAudioPlayerNode()) })

    init() {
        let node = source.node()
        engine.attach(node)
        engine.connect(node, to: engine.mainMixerNode, format: nil)
        node.volume = 0.7 // room for a pad on top of a pattern
        for node in hits.values {
            engine.attach(node)
            engine.connect(node, to: engine.mainMixerNode, format: Audio.format)
            node.volume = 0.5
        }
        #if DEBUG // for trying the app in the simulator without a sound (README)
        if UserDefaults.standard.bool(forKey: "silent") { engine.mainMixerNode.outputVolume = 0 }
        #endif
        watch(AVAudioSession.interruptionNotification) // a call, or another app's sound
        watch(AVAudioSession.routeChangeNotification) { note in // headphones pulled out: not on through the speaker
            note.userInfo?[AVAudioSessionRouteChangeReasonKey] as? UInt
                == AVAudioSession.RouteChangeReason.oldDeviceUnavailable.rawValue
        }
        watch(.AVAudioEngineConfigurationChange)
    }

    /// Stop when this happens.
    private func watch(_ name: Notification.Name, when matters: @escaping @Sendable (Notification) -> Bool = { _ in true }) {
        NotificationCenter.default.addObserver(forName: name, object: nil, queue: .main) { [weak self] note in
            guard matters(note) else { return }
            MainActor.assumeIsolated { self?.stop() }
        }
    }

    // MARK: - What to play

    /// Is this the kit it plays? Not while its samples are on their way: the one before goes on until then.
    func plays(_ kit: Kit) -> Bool { self.kit?.id == kit.id }

    /// The kit to play, now or at the next start. The same kit again when Shuffle changed it.
    func show(_ kit: Kit) {
        guard kit != self.kit else { return }
        if kit.id != self.kit?.id { (wanted, muted) = (nil, []) }
        muted = muted.filter { kit.pads[$0] == self.kit?.pads[$0] } // Shuffle brought another sample: it is to be heard
        self.kit = kit
        prepare()
    }

    /// Pressed by itself, a muted pad still sounds.
    func toggleMute(_ pad: Pad) {
        muted.formSymmetricDifference([pad])
        prepare()
    }

    /// The kit's page is closed.
    func leave() {
        stop()
        guard !muted.isEmpty else { return }
        muted = []
        prepare()
    }

    /// As in the TR-8S Kit Loader: a pattern's button starts it, and stops it when it already plays.
    func press(_ pattern: Pattern) {
        if isPlaying && pattern == self.pattern { return stop() }
        self.pattern = pattern
        if isPlaying { prepare() } else { start() }
    }

    func toggle() {
        if isPlaying { stop() } else { start() }
    }

    private func start() {
        guard wake() else { return }
        isPlaying = true
        heard = nil
        prepare()
    }

    func stop() {
        guard isPlaying else { return }
        isPlaying = false
        heard = nil
        source.stop()
        rest()
    }

    /// Plays one pad's sample, also over a pattern.
    func hit(_ pad: Pad) {
        guard let kit, let loaded, loaded.kit == kit else { return wanted = pad }
        wanted = nil
        guard let buffer = kit.sample(on: pad).flatMap({ loaded.sounds[$0] })?.buffer(), let node = hits[pad], wake() else { return }
        node.scheduleBuffer(buffer, at: nil, options: .interrupts)
        node.play()
        if !isPlaying { rest() }
    }

    // MARK: - The sound output

    /// Is the output open?
    private func wake() -> Bool {
        resting?.cancel()
        if engine.isRunning { return true }
        do {
            try AVAudioSession.sharedInstance().setCategory(.playback) // heard with the phone on silent too
            try AVAudioSession.sharedInstance().setActive(true)
            try engine.start()
            return true
        } catch {
            problem = "The sound can't start: \(error.localizedDescription)"
            return false
        }
    }

    /// Closes the output when nothing has played for a while: open, it uses the battery.
    private func rest() {
        resting?.cancel()
        resting = Task {
            try? await Task.sleep(for: .seconds(5)) // longer than any single hit
            if !Task.isCancelled { engine.stop() }
        }
    }

    /// Reads the kit, and works out its loop if a pattern plays, away from the main thread. A newer request takes the place of
    /// one under way.
    private func prepare() {
        preparing?.cancel()
        guard let kit else { return }
        let known = loaded?.kit.id == kit.id ? loaded?.sounds ?? [:] : [:]
        let pattern = isPlaying ? pattern : nil
        let muted = muted
        preparing = Task {
            let ready = await Self.make(kit, pattern, muted, known)
            guard !Task.isCancelled else { return }
            loaded = (kit, ready.sounds)
            missing = Set(Pad.allCases.filter { pad in kit.sample(on: pad).map { ready.sounds[$0] == nil } ?? false })
            if let loop = ready.loop, let pattern { play(loop, of: kit, pattern) }
            if let wanted { hit(wanted) }
        }
    }

    private func play(_ loop: Loop, of kit: Kit, _ pattern: Pattern) {
        guard isPlaying else { return }
        if heard == nil { source.start(loop) } else { source.set(loop) }
        heard = (kit, pattern)
    }

    @concurrent
    private static func make(_ kit: Kit, _ pattern: Pattern?, _ muted: Set<Pad>,
                             _ known: [URL: Audio]) async -> (loop: Loop?, sounds: [URL: Audio]) {
        let sounds = kit.load(known)
        let pads = Set(kit.pads.keys).subtracting(muted).compactMap { pad in kit.sample(on: pad).flatMap { sounds[$0] }.map { (pad, $0) } }
        return (pattern.map { Loop($0, Dictionary(uniqueKeysWithValues: pads)) }, sounds)
    }

    /// The pads that the pattern plays now, as heard.
    func lit() -> Set<Pad> {
        guard let heard, heard.kit.id == kit?.id else { return [] }
        let session = AVAudioSession.sharedInstance()
        return heard.pattern.struck(at: source.place, ago: session.outputLatency + session.ioBufferDuration, within: 0.09).subtracting(muted)
    }
}
