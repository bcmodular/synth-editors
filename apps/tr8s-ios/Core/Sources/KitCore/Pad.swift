/// The TR-8S's 11 instruments, in its own order.
public enum Pad: String, CaseIterable, Codable, Sendable, CodingKeyRepresentable {
    case BD, SD, LT, MT, HT, RS, HC, CH, OH, CC, RC

    /// The pad that cuts this one short: a closed hat cuts the open one.
    var chokedBy: Pad? { self == .OH ? .CH : nil }
}
