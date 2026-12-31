import AVFoundation
import KitCore
import Observation

/// Plays a pattern with a kit, over and over. Another kit or pattern comes in at the same place in the bar.
@Observable
final class Player {
    private(set) var isPlaying = false
    private(set) var pattern = Pattern.all[0]
    /// Pads of the kit whose sample can't be read.
    private(set) var missing: [Pad] = []
    var problem: String?

    @ObservationIgnored private var kit: Kit?
    @ObservationIgnored private var loaded: (kit: Kit, sounds: [Pad: Audio])?
    @ObservationIgnored private var preparing: Task<Void, Never>?
    @ObservationIgnored private var halting: Task<Void, Never>?
    @ObservationIgnored private let engine = AVAudioEngine()
    @ObservationIgnored private let source = LoopSource()

    init() {
        let node = source.node()
        engine.attach(node)
        engine.connect(node, to: engine.mainMixerNode, format: nil)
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

    /// The kit to play, now or at the next start.
    func show(_ kit: Kit) {
        guard kit != self.kit else { return }
        self.kit = kit
        missing = []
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
        halting?.cancel()
        engine.stop()
        source.reset()
        do {
            try AVAudioSession.sharedInstance().setCategory(.playback) // heard with the phone on silent too
            try AVAudioSession.sharedInstance().setActive(true)
            try engine.start()
            isPlaying = true
            prepare()
        } catch {
            problem = "The sound can't start: \(error.localizedDescription)"
        }
    }

    func stop() {
        guard isPlaying else { return }
        isPlaying = false
        preparing?.cancel()
        source.stop()
        halting = Task {
            try? await Task.sleep(for: .milliseconds(150)) // until it has faded out
            if !Task.isCancelled { engine.stop() }
        }
    }

    /// Reads the kit and works out its loop, away from the main thread. A newer request takes the place of one under way.
    private func prepare() {
        preparing?.cancel()
        guard isPlaying, let kit else { return }
        let known = loaded?.kit == kit ? loaded?.sounds : nil
        preparing = Task { [pattern] in
            let ready = await Self.make(kit, pattern, known)
            guard !Task.isCancelled else { return }
            loaded = (kit, ready.sounds)
            missing = Pad.allCases.filter { kit.pads[$0] != nil && ready.sounds[$0] == nil }
            source.set(ready.loop)
        }
    }

    @concurrent
    private static func make(_ kit: Kit, _ pattern: Pattern,
                             _ known: [Pad: Audio]?) async -> (loop: Loop, sounds: [Pad: Audio]) {
        let sounds = known ?? kit.load()
        return (Loop(pattern, sounds), sounds)
    }

    /// The pads that are heard now.
    func lit() -> Set<Pad> {
        guard isPlaying, loaded?.kit == kit else { return [] }
        let session = AVAudioSession.sharedInstance()
        return pattern.struck(at: source.place, ago: session.outputLatency + session.ioBufferDuration, within: 0.09)
    }
}
