import Foundation

/// The messages the extension's background script may send to the native
/// side (WebExtension/native.js), and the answers. Every value in and out is
/// plain JSON: dictionaries, arrays, strings, numbers, booleans.
///
///     { v: 1, op: "status" }             → { ok, v, root, state: "ready" | "missing" | "denied" }
///     { v: 1, op: "list", path: "/…/" }  → { ok, entries: [{ name, dir, size, mtime }] }
///     { v: 1, op: "read", path: "/…" }   → { ok, text }
///     { v: 1, op: "read-many", paths: ["/…", …] }
///                                        → { ok, files: [{ ok, text } | { ok: false, reason }] } in the same order
///     { v: 1, op: "open-app" }           → { ok }
///
/// A refusal is `{ ok: false, reason }`. The page never reaches this: it can
/// only ask the background script for "anything new?", and the background
/// script only builds paths inside the game folder (lib/paths.js). This side
/// checks every path again anyway.
public struct NativeEndpoint: Sendable {
    public static let protocolVersion = 1
    /// Files in one "read-many". Safari refuses native messages for a few seconds after about
    /// 150 in quick succession, so reads travel together (WebExtension/native.js).
    public static let maxPathsPerRead = 32
    /// Text in one "read-many" answer; files past it answer "later" and are asked for again.
    public static let maxBytesPerAnswer = 8 * 1024 * 1024

    public let reader: SaveFolderReader
    private let openApp: @Sendable () -> Bool

    public init(reader: SaveFolderReader, openApp: @escaping @Sendable () -> Bool = { false }) {
        self.reader = reader
        self.openApp = openApp
    }

    public func handle(_ message: Any?) -> [String: Any] {
        guard let request = message as? [String: Any], let op = request["op"] as? String else {
            return refuse("bad-request")
        }
        guard request["v"] as? Int == Self.protocolVersion else {
            return refuse("bad-version")
        }
        switch op {
        case "status":
            return [
                "ok": true,
                "v": Self.protocolVersion,
                "root": reader.policy.root,
                "state": reader.folderState().rawValue,
            ]
        case "list":
            guard let path = Self.path(in: request) else { return refuse("bad-request") }
            switch reader.list(path) {
            case .success(let entries):
                return ["ok": true, "entries": entries.map(Self.json)]
            case .failure(let failure):
                return refuse(failure.rawValue)
            }
        case "read":
            guard let path = Self.path(in: request) else { return refuse("bad-request") }
            switch reader.read(path) {
            case .success(let text):
                return ["ok": true, "text": text]
            case .failure(let failure):
                return refuse(failure.rawValue)
            }
        case "read-many":
            guard let paths = request["paths"] as? [Any], !paths.isEmpty, paths.count <= Self.maxPathsPerRead else {
                return refuse("bad-request")
            }
            var bytes = 0
            let files: [[String: Any]] = paths.map { item in
                guard let path = item as? String, !path.isEmpty, path.utf8.count <= SaveFolderPolicy.maxPathBytes else {
                    return ["ok": false, "reason": "bad-request"]
                }
                guard bytes < Self.maxBytesPerAnswer else { return ["ok": false, "reason": "later"] }
                switch reader.read(path) {
                case .success(let text):
                    bytes += text.utf8.count
                    return ["ok": true, "text": text]
                case .failure(let failure):
                    return ["ok": false, "reason": failure.rawValue]
                }
            }
            return ["ok": true, "files": files]
        case "open-app":
            return openApp() ? ["ok": true] : refuse("failed")
        default:
            return refuse("bad-request")
        }
    }

    private static func path(in request: [String: Any]) -> String? {
        guard let path = request["path"] as? String, !path.isEmpty, path.utf8.count <= SaveFolderPolicy.maxPathBytes else {
            return nil
        }
        return path
    }

    private static func json(_ entry: DirectoryEntry) -> [String: Any] {
        ["name": entry.name, "dir": entry.isDirectory, "size": entry.size, "mtime": entry.mtime]
    }

    private func refuse(_ reason: String) -> [String: Any] {
        ["ok": false, "reason": reason]
    }
}
