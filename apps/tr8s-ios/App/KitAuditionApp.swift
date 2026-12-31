import SwiftUI

@main
struct KitAuditionApp: App {
    @State private var library = Library()
    @State private var player = Player()
    @Environment(\.scenePhase) private var phase

    var body: some Scene {
        WindowGroup {
            LibraryView()
                .environment(library)
                .environment(player)
                .preferredColorScheme(.dark)
                .tint(Look.accent)
                .task { await library.open() }
                .task(id: phase == .active && library.isOpen) { if phase == .active && library.isOpen { await library.follow() } }
        }
    }
}
