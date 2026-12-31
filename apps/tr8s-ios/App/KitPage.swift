import KitCore
import SwiftUI

/// A kit's name, and its pads: a light for each, its sample, and Shuffle.
struct KitPage: View {
    @Environment(Library.self) private var library
    @Environment(Player.self) private var player
    @Environment(\.isShort) private var isShort
    let kit: Kit
    /// Is this the kit on the screen? Only its lights go on.
    let isShown: Bool
    /// Why its samples could not be copied.
    let trouble: String?
    let retry: () -> Void

    private var isReady: Bool { isShown && player.plays(kit) }

    var body: some View {
        ScrollView { // only with large text there is anything to scroll
            VStack(spacing: isShort ? 8 : 14) {
                VStack(spacing: isShort ? 0 : 2) {
                    Text(kit.name).font(isShort ? .title3.bold() : .title.bold()).lineLimit(1).minimumScaleFactor(0.6)
                    Text(kit.group).font(isShort ? .caption : .subheadline).foregroundStyle(.secondary).lineLimit(1)
                }
                TimelineView(.animation(minimumInterval: 1 / 30, paused: !(isReady && player.isPlaying))) { _ in
                    grid(lit: isReady ? player.lit() : [])
                }
                if isShown && !isReady { arriving }
            }
            .padding(.horizontal)
            .padding(.top, isShort ? 4 : 16)
        }
        .scrollBounceBehavior(.basedOnSize)
    }

    /// Its samples are not on the phone yet.
    @ViewBuilder private var arriving: some View {
        if let trouble {
            VStack {
                Text(trouble).multilineTextAlignment(.center)
                Button("Try again", action: retry)
            }
            .font(.footnote)
        } else {
            ProgressView("Copying from the Mac…").font(.footnote)
        }
    }

    private func grid(lit: Set<Pad>) -> some View {
        LazyVGrid(columns: Array(repeating: GridItem(.flexible(), spacing: 8), count: 3), spacing: 8) {
            ForEach(Pad.allCases, id: \.self) { pad in
                PadCell(kit: kit, pad: pad, isLit: lit.contains(pad), isMissing: isReady && player.missing.contains(pad),
                        isMuted: isReady && player.muted.contains(pad), isReady: isReady)
            }
            if kit.isShuffled {
                Button("Reset shuffled pads", systemImage: "arrow.counterclockwise") { library.unshuffle(kit) }
                    .font(.caption)
                    .frame(maxWidth: .infinity, minHeight: isShort ? 44 : 50)
            }
        }
    }
}

/// Press it to hear it, hold it to mute it in patterns; the arrows bring another of the kit's samples.
private struct PadCell: View {
    @Environment(Library.self) private var library
    @Environment(Player.self) private var player
    @Environment(\.isShort) private var isShort
    let kit: Kit
    let pad: Pad
    let isLit: Bool
    let isMissing: Bool
    let isMuted: Bool
    /// Not while its samples are on their way.
    let isReady: Bool
    /// It was held just now: letting go is no press.
    @State private var isHeld = false

    private var sample: String { ((kit.pads[pad] ?? "") as NSString).deletingPathExtension }

    var body: some View {
        HStack(spacing: 0) {
            Button { if !isHeld { player.hit(pad) } } label: { label }
                .buttonStyle(PadStyle { isHeld = false })
                .simultaneousGesture(LongPressGesture(minimumDuration: 0.4).onEnded { _ in
                    isHeld = true
                    player.toggleMute(pad)
                })
                .sensoryFeedback(.impact, trigger: isMuted)
                .disabled(kit.pads[pad] == nil || isMissing || !isReady)
                .accessibilityLabel("\(pad.rawValue), \(isMissing ? "sample missing" : sample)")
                .accessibilityValue(isMuted ? "muted" : "")
                .accessibilityAction(named: isMuted ? "Unmute" : "Mute") { player.toggleMute(pad) }
            if kit.another(for: pad) != nil {
                Button("Shuffle \(pad.rawValue)", systemImage: "shuffle", action: shuffle)
                    .labelStyle(.iconOnly)
                    .font(.caption)
                    .frame(width: 36, height: isShort ? 44 : 50)
                    .contentShape(.rect)
                    .buttonStyle(.plain)
                    .foregroundStyle(.secondary)
            }
        }
        .background(isMuted ? AnyShapeStyle(.quaternary) : AnyShapeStyle(Look.color(pad).opacity(0.16)), in: .rect(cornerRadius: 8))
        .opacity(kit.pads[pad] == nil || isMissing ? 0.35 : 1)
    }

    private var label: some View {
        VStack(alignment: .leading, spacing: 3) {
            HStack(spacing: 6) {
                Circle().fill(isLit ? .white : Look.color(pad).opacity(0.45)).frame(width: 9, height: 9)
                Text(pad.rawValue).font(.subheadline.monospaced())
                if isMuted { Image(systemName: "speaker.slash.fill").font(.caption2) }
            }
            .foregroundStyle(isMuted ? .secondary : .primary)
            Text(sample).font(.caption2).foregroundStyle(.secondary).lineLimit(1).truncationMode(.middle)
        }
        .padding(.leading, 10)
        .frame(maxWidth: .infinity, minHeight: isShort ? 44 : 50, alignment: .leading)
        .contentShape(.rect)
    }

    /// The new sample is heard at once, unless a pattern plays it soon anyway.
    private func shuffle() {
        library.shuffle(pad, of: kit)
        guard let now = library.kit(kit.id) else { return }
        Task {
            do { try await library.fetch(now) } catch { return library.problem = error.localizedDescription }
            guard library.kit(kit.id) == now && player.plays(now) else { return } // shuffled on, or another kit
            player.show(now)
            if !player.isPlaying { player.hit(pad) }
        }
    }
}

private struct PadStyle: ButtonStyle {
    let onPress: () -> Void

    func makeBody(configuration: Configuration) -> some View {
        configuration.label.background(.white.opacity(configuration.isPressed ? 0.25 : 0), in: .rect(cornerRadius: 8))
            .onChange(of: configuration.isPressed) { if configuration.isPressed { onPress() } }
    }
}
