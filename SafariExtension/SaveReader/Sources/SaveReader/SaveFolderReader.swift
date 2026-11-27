import Foundation

/// One entry of a folder listing, in the units lib/listing.js expects:
/// size in bytes (0 for folders), modified time in whole seconds.
public struct DirectoryEntry: Equatable, Sendable {
    public let name: String
    public let isDirectory: Bool
    public let size: Int
    public let mtime: Int
}

/// Lists folders and reads files, only where `SaveFolderPolicy` allows, and
/// only ever for reading: files are opened `O_RDONLY`, and there is no code
/// here that writes, moves or deletes anything.
public struct SaveFolderReader: Sendable {
    public enum Failure: String, Error, Sendable {
        case badPath = "bad-path"
        case outside
        case notAllowed = "not-allowed"
        case missing
        case unreadable
        case tooBig = "too-big"
        case notAFile = "not-a-file"
    }

    /// Whether the game folder can be read at all.
    public enum FolderState: String, Sendable {
        /// The folder is there and readable.
        case ready
        /// No folder yet: the game has not saved on this Mac.
        case missing
        /// The folder is there but cannot be read (sandbox or permissions).
        case denied
    }

    /// lib/diff.js MAX_FILE_BYTES: one run is about 20 KB, a live save about 55 KB.
    public static let maxFileBytes = 2 * 1024 * 1024
    /// lib/listing.js MAX_LISTING_ROWS.
    public static let maxEntries = 20_000

    public let policy: SaveFolderPolicy

    public init(policy: SaveFolderPolicy) {
        self.policy = policy
    }

    public func folderState() -> FolderState {
        if access(policy.root, R_OK | X_OK) == 0 { return .ready }
        return errno == ENOENT || errno == ENOTDIR ? .missing : .denied
    }

    public func list(_ path: String) -> Result<[DirectoryEntry], Failure> {
        let real: String
        switch policy.check(path, for: .list) {
        case .success(let value): real = value
        case .failure(let refusal): return .failure(Failure(refusal))
        }
        let keys: [URLResourceKey] = [.isDirectoryKey, .fileSizeKey, .contentModificationDateKey]
        let urls: [URL]
        do {
            urls = try FileManager.default.contentsOfDirectory(
                at: URL(fileURLWithPath: real, isDirectory: true),
                includingPropertiesForKeys: keys,
                options: []
            )
        } catch {
            return .failure(Self.isMissing(error) ? .missing : .unreadable)
        }
        var entries: [DirectoryEntry] = []
        entries.reserveCapacity(min(urls.count, Self.maxEntries))
        // Sorted before the cap, so a folder past it always answers the same entries.
        let sorted = urls.sorted { $0.lastPathComponent < $1.lastPathComponent }
        for url in sorted.prefix(Self.maxEntries) {
            guard let values = try? url.resourceValues(forKeys: Set(keys)) else { continue }
            // A link is listed as itself, never as the folder it points to, so it is never walked into.
            let isDirectory = values.isDirectory ?? false
            let mtime = values.contentModificationDate.map { Int($0.timeIntervalSince1970.rounded(.down)) } ?? 0
            entries.append(DirectoryEntry(
                name: url.lastPathComponent,
                isDirectory: isDirectory,
                size: isDirectory ? 0 : max(0, values.fileSize ?? 0),
                mtime: max(0, mtime)
            ))
        }
        return .success(entries)
    }

    public func read(_ path: String) -> Result<String, Failure> {
        let real: String
        switch policy.check(path, for: .read) {
        case .success(let value): real = value
        case .failure(let refusal): return .failure(Failure(refusal))
        }
        // O_NOFOLLOW: if the file was swapped for a link since the check, refuse rather than follow it.
        // O_NONBLOCK: a pipe named like a run cannot hang the extension; the regular-file check refuses it.
        // (A folder above it swapped for a link in between is not caught here; the sandbox still keeps
        // any such read inside the game folder, and swapping needs write access to it anyway.)
        let fd = open(real, O_RDONLY | O_NOFOLLOW | O_NONBLOCK | O_CLOEXEC)
        guard fd >= 0 else { return .failure(errno == ENOENT ? .missing : .unreadable) }
        let handle = FileHandle(fileDescriptor: fd, closeOnDealloc: true)
        var info = stat()
        guard fstat(fd, &info) == 0 else { return .failure(.unreadable) }
        guard (info.st_mode & S_IFMT) == S_IFREG else { return .failure(.notAFile) }
        guard info.st_size <= Self.maxFileBytes else { return .failure(.tooBig) }
        let data: Data
        do {
            data = try handle.read(upToCount: Self.maxFileBytes + 1) ?? Data()
        } catch {
            return .failure(.unreadable)
        }
        // The game may be writing it right now: a file that grew past the cap is left for next time.
        guard data.count <= Self.maxFileBytes else { return .failure(.tooBig) }
        // Same as a browser's fetch().text(): invalid UTF-8 becomes U+FFFD, never an error.
        return .success(String(decoding: data, as: UTF8.self))
    }

    private static func isMissing(_ error: Error) -> Bool {
        let nsError = error as NSError
        if nsError.domain == NSCocoaErrorDomain {
            return nsError.code == NSFileReadNoSuchFileError || nsError.code == NSFileNoSuchFileError
        }
        return nsError.domain == NSPOSIXErrorDomain && nsError.code == Int(ENOENT)
    }
}

extension SaveFolderReader.Failure {
    init(_ refusal: SaveFolderPolicy.Refusal) {
        switch refusal {
        case .badPath: self = .badPath
        case .outside: self = .outside
        case .notAllowed: self = .notAllowed
        case .missing: self = .missing
        }
    }
}
