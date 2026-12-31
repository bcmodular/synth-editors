import Foundation

/// Whether a kit is a favourite, in the small file the TR-8S Kit Loader keeps in each kit folder. It follows the rules of
/// apps/tr8s/src/kits/kit_marks.py: a favourite is never hidden, and a file with nothing left in it is removed.
/// Whatever else is in the file, tags included, stays.
public enum Marks {
    static let file = "tr8s-kit.json"
    private static let favourite = "favourite", hidden = "hidden"

    /// The file is there, but isn't one of ours, or is damaged. It is left alone.
    public struct NotMarks: LocalizedError {
        public var errorDescription: String? { "The kit's \(file) can't be read, so it was left as it is." }
    }

    public static func isFavourite(_ folder: URL) -> Bool {
        (try? content(folder))?[favourite] as? Bool == true
    }

    public static func setFavourite(_ on: Bool, in folder: URL) throws {
        var content = try content(folder)
        content[favourite] = on ? true : nil
        if on { content[hidden] = nil }
        let url = folder.appending(path: file)
        if !content.isEmpty {
            let options: JSONSerialization.WritingOptions = [.prettyPrinted, .sortedKeys, .withoutEscapingSlashes]
            try JSONSerialization.data(withJSONObject: content, options: options).write(to: url, options: .atomic)
        } else if FileManager.default.fileExists(atPath: url.path) {
            try FileManager.default.removeItem(at: url)
        }
    }

    private static func content(_ folder: URL) throws -> [String: Any] {
        let url = folder.appending(path: file)
        guard FileManager.default.fileExists(atPath: url.path) else { return [:] }
        guard let content = try? JSONSerialization.jsonObject(with: Data(contentsOf: url)) as? [String: Any]
        else { throw NotMarks() }
        return content
    }
}
