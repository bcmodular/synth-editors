import KitCore
import SwiftUI

/// One kit at a time: swipe for the next one, while the pattern goes on.
struct KitPager: View {
    @Environment(Player.self) private var player
    @Environment(\.scenePhase) private var phase
    let kits: [Kit]
    @State private var shown: Kit.ID?

    init(kits: [Kit], start: Kit) {
        self.kits = kits
        _shown = State(initialValue: start.id)
    }

    private var place: Int { kits.firstIndex { $0.id == shown } ?? 0 }

    var body: some View {
        @Bindable var player = player
        VStack(spacing: 20) {
            pages
            StarButton(kit: kits[place])
            PatternButtons()
            controls
        }
        .padding(.bottom)
        .navigationTitle("\(place + 1) of \(kits.count)")
        .navigationBarTitleDisplayMode(.inline)
        .sensoryFeedback(.selection, trigger: shown)
        .onChange(of: shown, initial: true) { if shown != nil { player.show(kits[place]) } }
        .onChange(of: phase) { if phase == .background { player.stop() } }
        .onDisappear { player.stop() }
        .alert("Something went wrong", isPresented: .constant(player.problem != nil)) {
            Button("OK") { player.problem = nil }
        } message: {
            Text(player.problem ?? "")
        }
    }

    private var pages: some View {
        ScrollView(.horizontal) {
            LazyHStack(spacing: 0) {
                ForEach(kits) { kit in
                    KitPage(kit: kit, isShown: kit.id == shown).containerRelativeFrame(.horizontal)
                }
            }
            .scrollTargetLayout()
        }
        .scrollTargetBehavior(.paging)
        .scrollPosition(id: $shown)
        .scrollIndicators(.hidden)
    }

    private var controls: some View {
        HStack(spacing: 44) {
            step("Previous kit", "backward.fill", by: -1)
            Button(player.isPlaying ? "Stop" : "Play", systemImage: player.isPlaying ? "stop.circle.fill" : "play.circle.fill") {
                player.toggle()
            }
            .font(.system(size: 72))
            step("Next kit", "forward.fill", by: 1)
        }
        .labelStyle(.iconOnly)
    }

    private func step(_ name: String, _ image: String, by step: Int) -> some View {
        let next = place + step
        return Button(name, systemImage: image) {
            withAnimation { shown = kits[next].id }
        }
        .font(.title)
        .frame(width: 56, height: 56)
        .disabled(!kits.indices.contains(next))
    }
}

/// Not on the page itself: a page that still slides after a swipe takes no taps, and this is what follows one.
private struct StarButton: View {
    @Environment(Library.self) private var library
    let kit: Kit

    var body: some View {
        let on = library.favourites.contains(kit.id)
        Button { library.toggleFavourite(kit) } label: {
            Label(on ? "Favourite" : "Add to favourites", systemImage: on ? "star.fill" : "star")
                .font(.headline)
                .frame(maxWidth: .infinity, minHeight: 50)
                .background(.quaternary, in: .rect(cornerRadius: 10))
        }
        .sensoryFeedback(.impact, trigger: library.favourites)
        .padding(.horizontal)
    }
}

/// The patterns, the one that plays filled in.
private struct PatternButtons: View {
    @Environment(Player.self) private var player

    var body: some View {
        LazyVGrid(columns: Array(repeating: GridItem(.flexible()), count: 3)) {
            ForEach(Pattern.all) { pattern in
                let picked = pattern == player.pattern
                let on = picked && player.isPlaying
                Button { player.press(pattern) } label: {
                    Text(pattern.name)
                        .font(.callout.weight(.medium))
                        .frame(maxWidth: .infinity, minHeight: 44)
                        .foregroundStyle(on ? AnyShapeStyle(.black) : AnyShapeStyle(.primary))
                        .background(on ? AnyShapeStyle(.tint) : AnyShapeStyle(.quaternary), in: .rect(cornerRadius: 10))
                        .overlay { if picked { RoundedRectangle(cornerRadius: 10).strokeBorder(.tint) } }
                }
                .buttonStyle(.plain)
                .accessibilityAddTraits(on ? .isSelected : [])
            }
        }
        .padding(.horizontal)
    }
}
