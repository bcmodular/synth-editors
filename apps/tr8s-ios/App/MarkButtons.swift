import KitCore
import SwiftUI

/// What you decide about a kit. They are not on its page: a page that still slides after a swipe takes no taps, and these are
/// what follows one. Reviewed and Hide are the last word on a kit, so they go on to the next.
struct MarkButtons: View {
    @Environment(Library.self) private var library
    @Environment(\.isShort) private var isShort
    let kit: Kit
    let next: () -> Void

    var body: some View {
        let marks = library.marks(of: kit.id)
        HStack {
            button("Favourite", "star", on: marks.favourite) {
                library.mark(kit) { $0.decide(favourite: !marks.favourite) }
            }
            button("Hide", "eye.slash", on: marks.hidden) {
                decide(!marks.hidden) { $0.decide(hidden: $1) }
            }
            button("Reviewed", "checkmark.circle", on: marks.reviewed) {
                decide(!marks.reviewed) { $0.reviewed = $1 }
            }
        }
        .sensoryFeedback(.impact, trigger: marks)
        .padding(.horizontal)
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
