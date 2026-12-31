import KitCore

/// A line of the list: a folder, or a kit in one that is open. The folders are in one another as on the Mac.
struct Row: Identifiable {
    let id: String
    let depth: Int
    /// None: a folder.
    let kit: Kit?
    var count = 0
    var isOpen = false

    static func id(of kit: Kit.ID) -> String { "kit:\(kit)" }

    /// Folder by folder. As text, "Tape 2" would come between "Tape" and "Tape/Warm".
    static func sorted(_ kits: [Kit]) -> [Kit] {
        let paths = kits.map { (kit: $0, parts: $0.group.split(separator: "/")) }
        return paths.sorted { one, other in
            if one.parts != other.parts { return one.parts.lexicographicallyPrecedes(other.parts) }
            return one.kit.name.localizedStandardCompare(other.kit.name) == .orderedAscending
        }.map { $0.kit }
    }

    /// The folders a kit is in, from the outside: "Dusty", "Dusty/Tape".
    static func folders(of kit: Kit) -> [String] {
        var folders: [String] = []
        for part in kit.group.split(separator: "/") { folders.append(folders.last.map { "\($0)/\(part)" } ?? String(part)) }
        return folders
    }

    /// kits: sorted.
    static func list(_ kits: [Kit], isOpen: (String) -> Bool) -> [Row] {
        var rows: [Row] = []
        var places: [String: Int] = [:] // of the folders' rows
        for kit in kits {
            let folders = folders(of: kit)
            var isSeen = true
            for (depth, folder) in folders.enumerated() where isSeen {
                let place = places[folder] ?? rows.count
                if place == rows.count {
                    places[folder] = place
                    rows.append(Row(id: folder, depth: depth, kit: nil, isOpen: isOpen(folder)))
                }
                rows[place].count += 1
                isSeen = rows[place].isOpen
            }
            if isSeen { rows.append(Row(id: id(of: kit.id), depth: folders.count, kit: kit)) }
        }
        return rows
    }
}
