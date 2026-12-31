import KitCore
import SwiftUI

/// Colours, as in the TR-8S Kit Loader (apps/tr8s/src/window/look.py).
enum Look {
    static let accent = Color(red: 1, green: 0.67, blue: 0.29)

    /// COLORS in apps/tr8s/src/window/tag_colors.py.
    static let tags: [Color] = [0xFF6B6B, 0xF2D14B, 0xA8D94A, 0x3FCF7F, 0x35CFC4, 0x5BB8FF, 0x8B97FF, 0xB98AFF, 0xF57FD0, 0xD3A27A]
        .map { (rgb: Int) in
            Color(red: Double(rgb >> 16) / 255, green: Double(rgb >> 8 & 255) / 255, blue: Double(rgb & 255) / 255)
        }

    static func color(_ pad: Pad) -> Color {
        switch pad {
        case .BD: Color(red: 1, green: 0.29, blue: 0.29)
        case .SD: Color(red: 1, green: 0.61, blue: 0.24)
        case .LT, .MT, .HT: Color(red: 1, green: 0.88, blue: 0.28)
        case .RS: Color(red: 0.71, green: 0.89, blue: 0.29)
        case .HC: Color(red: 0.25, green: 0.83, blue: 0.42)
        case .CH, .OH: Color(red: 0.31, green: 0.82, blue: 0.96)
        case .CC, .RC: Color(red: 0.62, green: 0.36, blue: 1)
        }
    }
}
