import Foundation

/// Which paths SpireVault Sync may list or read. Decisions only: the one
/// thing this touches on disk is `realpath`, to see where a path really leads.
///
///     <root>/<any folder, up to 6 deep>                      may be listed
///     <root>/steam/<17-digit Steam ID>/…/<name>.run          may be read
///     <root>/steam/<17-digit Steam ID>/…/current_run.save    may be read
///     <root>/steam/<17-digit Steam ID>/…/current_run_mp.save may be read
///
/// `<root>` is the game's own folder, `~/Library/Application Support/SlayTheSpire2`
/// under the player's real home. Nothing else is ever opened, and nothing is
/// ever written. The extension's sandbox enforces the same folder, read-only,
/// a second time (Extension/Extension.entitlements).
public struct SaveFolderPolicy: Sendable {
    public enum Access: Sendable {
        case list
        case read
    }

    public enum Refusal: String, Error, Sendable {
        /// Not an absolute, plain path: relative, "." or "..", empty parts, control characters, too long.
        case badPath = "bad-path"
        /// Outside the game folder, or leads outside it through a link.
        case outside
        /// Inside the game folder, but not a folder that may be listed or a file that may be read.
        case notAllowed = "not-allowed"
        /// Does not exist (or the game folder itself does not).
        case missing
    }

    /// Where Slay the Spire 2 keeps its saves, below the home folder.
    public static let gameFolder = "Library/Application Support/SlayTheSpire2"
    public static let maxPathBytes = 4096
    /// `steam/<id>/modded/profile1/saves/history` is six folders deep.
    public static let maxListDepth = 6
    /// `steam/<id>/modded/profile1/saves/history/<name>.run` is seven parts deep.
    public static let maxReadDepth = 7
    /// lib/paths.js RUN_FILE allows 1 to 200 characters before ".run".
    public static let maxRunNameLength = 200

    /// The game folder: absolute, no trailing slash.
    public let root: String

    public init(root: String) {
        var trimmed = root
        while trimmed.count > 1 && trimmed.hasSuffix("/") { trimmed.removeLast() }
        self.root = trimmed
    }

    /// The policy for this Mac's player: the game folder under their real home.
    public static func standard() -> SaveFolderPolicy {
        SaveFolderPolicy(root: realHomeDirectory() + "/" + gameFolder)
    }

    /// The player's home folder. Inside the sandbox `NSHomeDirectory()` is the
    /// extension's own container, so ask the user database instead.
    public static func realHomeDirectory() -> String {
        if let entry = getpwuid(getuid()), let dir = entry.pointee.pw_dir {
            return String(cString: dir)
        }
        return NSHomeDirectoryForUser(NSUserName()) ?? NSHomeDirectory()
    }

    /// The real path to open for `path`, or why it is refused.
    public func check(_ path: String, for access: Access) -> Result<String, Refusal> {
        // A file is asked for by its name; only folders end in "/".
        if access == .read && path.hasSuffix("/") { return .failure(.badPath) }
        guard let parts = Self.components(of: path), let rootParts = Self.components(of: root) else {
            return .failure(.badPath)
        }
        guard let relative = Self.relative(parts, under: rootParts) else { return .failure(.outside) }
        guard Self.allows(relative, for: access) else { return .failure(.notAllowed) }
        // Follow links, then ask again: a link may not lead out of the folder,
        // nor turn a file that may be read into one that may not.
        guard let realRoot = Self.realPath(root), let realRootParts = Self.components(of: realRoot) else {
            return .failure(.missing)
        }
        guard let real = Self.realPath(path), let realParts = Self.components(of: real) else {
            return .failure(.missing)
        }
        guard let realRelative = Self.relative(realParts, under: realRootParts) else { return .failure(.outside) }
        guard Self.allows(realRelative, for: access) else { return .failure(.outside) }
        return .success(real)
    }

    // MARK: - Rules

    static func allows(_ relative: [Substring], for access: Access) -> Bool {
        switch access {
        case .list:
            return relative.count <= maxListDepth
        case .read:
            guard relative.count >= 3, relative.count <= maxReadDepth else { return false }
            guard relative[0] == "steam", isSteamId(relative[1]), let name = relative.last else { return false }
            return isRunFile(name) || isLiveSave(name)
        }
    }

    static func isSteamId(_ name: Substring) -> Bool {
        name.utf8.count == 17 && name.utf8.allSatisfy { $0 >= 0x30 && $0 <= 0x39 }
    }

    /// A finished run. `<name>.run.backup` does not end in ".run" and is never read.
    static func isRunFile(_ name: Substring) -> Bool {
        guard name.hasSuffix(".run") else { return false }
        let stem = name.dropLast(4)
        return !stem.isEmpty && stem.count <= maxRunNameLength && !stem.contains("\\")
    }

    /// The run in progress: solo, or co-op.
    static func isLiveSave(_ name: Substring) -> Bool {
        name == "current_run.save" || name == "current_run_mp.save"
    }

    // MARK: - Paths

    /// The parts of an absolute path, or nil when it is not a plain absolute
    /// path. One trailing slash is allowed (folders are asked for that way).
    static func components(of path: String) -> [Substring]? {
        guard path.hasPrefix("/"), !path.isEmpty, path.utf8.count <= maxPathBytes else { return nil }
        guard !path.unicodeScalars.contains(where: { $0.value < 0x20 || $0.value == 0x7F }) else { return nil }
        var parts = path.split(separator: "/", omittingEmptySubsequences: false).dropFirst()
        if parts.last == "" { parts = parts.dropLast() }
        guard !parts.contains(where: { $0.isEmpty || $0 == "." || $0 == ".." }) else { return nil }
        return Array(parts)
    }

    /// `parts` below `rootParts`, or nil when the path is not the root or inside it.
    static func relative(_ parts: [Substring], under rootParts: [Substring]) -> [Substring]? {
        guard parts.count >= rootParts.count, Array(parts.prefix(rootParts.count)) == rootParts else { return nil }
        return Array(parts.dropFirst(rootParts.count))
    }

    static func realPath(_ path: String) -> String? {
        guard let resolved = realpath(path, nil) else { return nil }
        defer { free(resolved) }
        return String(cString: resolved)
    }
}
