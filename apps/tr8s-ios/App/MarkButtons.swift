import KitCore
import SwiftUI

/// What you decide about a kit. They are not on its page: a page that still slides after a swipe takes no taps, and these are
/// what follows one. Reviewed and Hide are the last word on a kit, so they go on to the next.
struct MarkButtons: View {
    @Environment(Library.self) private var library
    @Environment(\.isShort) private var isShort
    let kit: Kit
    let next: () -> Void
    @State private var picksTags = false

    var body: some View {
        let marks = library.marks(of: kit.id)
        HStack {
            button("Favourite", "star", on: marks.favourite) {
                library.mark(kit) { $0.star(!marks.favourite) }
            }
            button("Tags", "tag", on: !marks.tags.isEmpty) { picksTags = true }
            button("Hide", "eye.slash", on: marks.hidden) {
                decide(!marks.hidden) { $0.hide($1) }
            }
            button("Reviewed", "checkmark.circle", on: marks.reviewed) {
                decide(!marks.reviewed) { $0.reviewed = $1 }
            }
        }
        .sensoryFeedback(.impact, trigger: marks)
        .padding(.horizontal)
        .sheet(isPresented: $picksTags) { TagPicker(kit: kit).presentationDetents([.medium, .large]) }
    }

    private func decide(_ on: Bool, _ change: (inout Marks, Bool) -> Void) {
        library.mark(kit) { change(&$0, on) }
        if on { next() }
    }

    private func button(_ name: String, _ image: String, on: Bool, _ act: @escaping () -> Void) -> some View {
        Button(action: act) {
            VStack(spacing: isShort ? 1 : 4) {
                Image(systemName: image).symbolVariant(on ? .fill : .none).font(.title3).frame(height: 24)
                    .accessibilityHidden(true) // a checkmark would say "selected"
                Text(name).font(.caption)
            }
            .frame(maxWidth: .infinity, minHeight: isShort ? 46 : 56)
            .foregroundStyle(on ? AnyShapeStyle(.tint) : AnyShapeStyle(.primary))
            .background(.quaternary, in: .rect(cornerRadius: 10))
        }
        .buttonStyle(.plain)
        .accessibilityAddTraits(on ? .isSelected : [])
    }
}

/// The tags that any kit has, with a tick at this kit's, and a field for a new one.
private struct TagPicker: View {
    @Environment(Library.self) private var library
    @Environment(\.dismiss) private var dismiss
    let kit: Kit
    @State private var new = ""

    var body: some View {
        let mine = library.marks(of: kit.id).tags
        NavigationStack {
            List {
                TextField("New tag", text: $new).submitLabel(.done).onSubmit(add)
                ForEach(library.tags, id: \.self) { tag in
                    Button { library.toggleTag(tag, of: kit) } label: {
                        HStack {
                            Text(tag).foregroundStyle(.primary)
                            Spacer()
                            if mine.contains(tag) { Image(systemName: "checkmark") }
                        }
                        .contentShape(.rect)
                    }
                    .buttonStyle(.plain)
                    .accessibilityAddTraits(mine.contains(tag) ? .isSelected : [])
                }
            }
            .navigationTitle("Tags of \(kit.name)")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar { Button("Done") { add(); dismiss() } }
        }
    }

    /// A tag that the kit has already stays on it.
    private func add() {
        let has = library.marks(of: kit.id).tags.contains { $0.lowercased() == new.trimmingCharacters(in: .whitespaces).lowercased() }
        if !has { library.toggleTag(new, of: kit) }
        new = ""
    }
}
