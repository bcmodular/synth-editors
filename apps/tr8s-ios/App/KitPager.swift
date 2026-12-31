import KitCore
import SwiftUI

/// One kit at a time: swipe for the next one, while the pattern goes on.
struct KitPager: View {
    @Environment(Library.self) private var library
    @Environment(Player.self) private var player
    @Environment(\.scenePhase) private var phase
    let kits: [Kit.ID]
    @State private var shown: Kit.ID?
    @State private var isShort = false
    @State private var trouble: String?

    init(kits: [Kit.ID], start: Kit.ID) {
        self.kits = kits
        _shown = State(initialValue: start)
    }

    private var place: Int { kits.firstIndex { $0 == shown } ?? 0 }
    /// As it is now: Shuffle may have changed it. None for a moment while the pages are laid out.
    private var kit: Kit? { shown.flatMap(library.kit) }

    var body: some View {
        @Bindable var player = player
        VStack(spacing: isShort ? 8 : 16) {
            pages
            if let kit {
                TagRow(kit: kit)
                MarkButtons(kit: kit, next: next)
            }
            PatternButtons()
            controls
        }
        .padding(.bottom, isShort ? 4 : 16)
        .environment(\.isShort, isShort)
        .onGeometryChange(for: Bool.self) { $0.size.height < 660 } action: { isShort = $0 }
        .navigationTitle("\(place + 1) of \(kits.count)")
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            UndoButton { kit in if kits.contains(kit) { withAnimation { shown = kit } } }
        }
        .sensoryFeedback(.selection, trigger: shown)
        .task(id: kit) { await bring() }
        .onChange(of: phase) { if phase == .background { player.stop() } }
        .onDisappear { player.leave() }
        .problem($player.problem)
    }

    private var pages: some View {
        ScrollView(.horizontal) {
            LazyHStack(spacing: 0) {
                ForEach(kits.compactMap(library.kit)) { kit in
                    KitPage(kit: kit, isShown: kit.id == shown, trouble: trouble) { Task { await bring() } }
                        .containerRelativeFrame(.horizontal)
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
            .font(.system(size: isShort ? 48 : 64))
            step("Next kit", "forward.fill", by: 1)
        }
        .labelStyle(.iconOnly)
    }

    private func step(_ name: String, _ image: String, by step: Int) -> some View {
        Button(name, systemImage: image) { go(by: step) }
            .font(.title)
            .frame(width: 56, height: isShort ? 48 : 56)
            .disabled(!kits.indices.contains(place + step))
    }

    /// Plays the kit once its samples are on the phone, then gets those of the next ones.
    private func bring() async {
        guard let kit else { return }
        trouble = nil
        do {
            try await library.fetch(kit)
            guard !Task.isCancelled else { return }
            player.show(kit)
            for later in kits.dropFirst(place + 1).prefix(3).compactMap(library.kit) { try? await library.fetch(later) }
        } catch {
            if !Task.isCancelled { trouble = error.localizedDescription }
        }
    }

    private func next() { go(by: 1) }

    private func go(by step: Int) {
        guard kits.indices.contains(place + step) else { return }
        let kit = kits[place + step]
        withAnimation { shown = kit }
    }
}

extension EnvironmentValues {
    /// Is the screen a low one, as of an iPhone SE? Then everything is a little smaller, so that all pads fit.
    @Entry var isShort = false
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
