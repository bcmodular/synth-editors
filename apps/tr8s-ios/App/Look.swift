import KitCore
import SwiftUI

/// Colours, as in the TR-8S Kit Loader (apps/tr8s/src/window/look.py).
enum Look {
    static let accent = Color(red: 1, green: 0.67, blue: 0.29)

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
