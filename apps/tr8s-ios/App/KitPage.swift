import KitCore
import SwiftUI

/// A kit's name, its star, and its pads with a light for each.
struct KitPage: View {
    @Environment(Library.self) private var library
    @Environment(Player.self) private var player
    let kit: Kit
    /// Is this the kit on the screen? Only its lights go on.
    let isShown: Bool

    var body: some View {
        VStack(spacing: 20) {
            VStack(spacing: 4) {
                Text(kit.name).font(.largeTitle.bold()).multilineTextAlignment(.center)
                Text(kit.group).foregroundStyle(.secondary)
            }
            star
            TimelineView(.animation(minimumInterval: 1 / 30, paused: !(isShown && player.isPlaying))) { _ in
                PadGrid(kit: kit, lit: isShown ? player.lit() : [], missing: isShown ? player.missing : [])
            }
            Spacer(minLength: 0)
        }
        .padding()
    }

    private var star: some View {
        let on = library.favourites.contains(kit.id)
        return Button { library.toggleFavourite(kit) } label: {
            Label(on ? "Favourite" : "Add to favourites", systemImage: on ? "star.fill" : "star")
                .font(.headline)
                .padding(.horizontal, 24)
                .frame(minHeight: 50)
                .background(.quaternary, in: .capsule)
        }
        .sensoryFeedback(.impact, trigger: on)
    }
}

private struct PadGrid: View {
    let kit: Kit
    let lit: Set<Pad>
    let missing: [Pad]

    var body: some View {
        LazyVGrid(columns: Array(repeating: GridItem(.flexible()), count: 4)) {
            ForEach(Pad.allCases, id: \.self) { pad in
                HStack(spacing: 6) {
                    Circle()
                        .fill(lit.contains(pad) ? .white : Look.color(pad).opacity(0.45))
                        .frame(width: 9, height: 9)
                    Text(pad.rawValue).font(.subheadline.monospaced())
                }
                .frame(maxWidth: .infinity, minHeight: 40)
                .background(Look.color(pad).opacity(0.16), in: .rect(cornerRadius: 8))
                .opacity(kit.pads[pad] == nil || missing.contains(pad) ? 0.3 : 1)
                .accessibilityElement()
                .accessibilityLabel(missing.contains(pad) ? "\(pad.rawValue), sample missing" : pad.rawValue)
            }
        }
    }
}
