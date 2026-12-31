import KitCore
import SwiftUI

/// The tags that any kit has, this kit's filled in: a tap gives or takes one. Not on the kit's page, as the other marks (MarkButtons).
struct TagRow: View {
    @Environment(Library.self) private var library
    @Environment(\.isShort) private var isShort
    let kit: Kit
    /// The kit's own first, as they were when it came: a tag that is tapped stays where it is.
    @State private var order: [String] = []
    @State private var isNaming = false
    @State private var new = ""

    var body: some View {
        let mine = library.marks(of: kit.id).tags
        let colors = library.tagColors
        ScrollView(.horizontal) {
            HStack(spacing: 8) {
                Button { isNaming = true } label: { chip(Text("\(Image(systemName: "plus")) Tag"), .secondary, on: false) }
                    .accessibilityLabel("New tag")
                ForEach(mine.filter { !order.contains($0) } + order, id: \.self) { tag in
                    let on = mine.contains(tag)
                    Button { library.toggleTag(tag, of: kit) } label: { chip(Text(tag), colors[tag] ?? .secondary, on: on) }
                        .accessibilityAddTraits(on ? .isSelected : [])
                }
            }
            .buttonStyle(.plain)
            .padding(.horizontal)
        }
        .scrollIndicators(.hidden)
        .id(kit.id) // from the start again
        .sensoryFeedback(.selection, trigger: mine)
        .onChange(of: kit.id, initial: true) { order = mine + library.tags.filter { !mine.contains($0) } }
        .alert("New tag", isPresented: $isNaming) {
            TextField("Such as Clean", text: $new)
            Button("Add", action: add)
            Button("Cancel", role: .cancel) { new = "" }
        }
    }

    private func chip(_ text: Text, _ color: Color, on: Bool) -> some View {
        text.font(.footnote.weight(.medium)).lineLimit(1)
            .padding(.horizontal, 12)
            .frame(height: isShort ? 28 : 32)
            .foregroundStyle(on ? .black : color)
            .background(color.opacity(on ? 1 : 0.18), in: .capsule)
            .contentShape(.capsule)
    }

    private func add() {
        library.addTag(new, to: kit)
        new = ""
    }
}
