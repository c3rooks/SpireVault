import Foundation
import Testing
@testable import SaveReader

/// A throwaway game folder, with things a reader must refuse planted around it:
///
///     <tmp>/home/Library/Application Support/SlayTheSpire2/      ← root
///         loose.run                                              ← a run outside any account
///         steam/76561190000000001/
///             profile1/saves/
///                 current_run.save   current_run_mp.save   progress.save
///                 history/  1777000000.run  1777000000.run.backup  big.run (over 2 MB)
///                           notes.txt  outside.run → <tmp>/secret.txt  hosts.run → /etc/hosts
///             modded/profile1/saves/history/1777020000.run
///             escape → <tmp>/home                                ← a folder link out of the root
///         steam/12345/profile1/saves/history/a.run               ← not a Steam ID
///     <tmp>/home/Library/Application Support/SlayTheSpire2-copy/steam/76561190000000001/x.run
///     <tmp>/secret.txt
final class Fixture {
    let base: String
    let root: String
    let account: String
    let history: String
    let reader: SaveFolderReader
    var policy: SaveFolderPolicy { reader.policy }

    init() throws {
        let tmp = FileManager.default.temporaryDirectory.appendingPathComponent("savereader-\(UUID().uuidString)")
        // /var is a link to /private/var: work from the real path, as the extension does from the real home.
        try FileManager.default.createDirectory(at: tmp, withIntermediateDirectories: true)
        base = SaveFolderPolicy.realPath(tmp.path)!
        root = base + "/home/Library/Application Support/SlayTheSpire2"
        account = root + "/steam/76561190000000001"
        history = account + "/profile1/saves/history"
        reader = SaveFolderReader(policy: SaveFolderPolicy(root: root))

        try write(history + "/1777000000.run", #"{"seed":"A"}"#)
        try write(history + "/1777000000.run.backup", "backup")
        try write(history + "/notes.txt", "notes")
        try write(history + "/big.run", String(repeating: "x", count: SaveFolderReader.maxFileBytes + 1))
        try write(account + "/profile1/saves/current_run.save", #"{"act":1}"#)
        try write(account + "/profile1/saves/current_run_mp.save", #"{"act":2}"#)
        try write(account + "/profile1/saves/progress.save", "progress")
        try write(account + "/modded/profile1/saves/history/1777020000.run", #"{"seed":"M"}"#)
        try write(root + "/loose.run", "loose")
        try write(root + "/steam/12345/profile1/saves/history/a.run", "not an account")
        try write(base + "/home/Library/Application Support/SlayTheSpire2-copy/steam/76561190000000001/x.run", "copy")
        try write(base + "/secret.txt", "secret")
        try FileManager.default.createSymbolicLink(atPath: history + "/outside.run", withDestinationPath: base + "/secret.txt")
        try FileManager.default.createSymbolicLink(atPath: history + "/hosts.run", withDestinationPath: "/etc/hosts")
        try FileManager.default.createSymbolicLink(atPath: account + "/escape", withDestinationPath: base + "/home")
    }

    deinit {
        try? FileManager.default.removeItem(atPath: base)
    }

    private func write(_ path: String, _ text: String) throws {
        let url = URL(fileURLWithPath: path)
        try FileManager.default.createDirectory(at: url.deletingLastPathComponent(), withIntermediateDirectories: true)
        try Data(text.utf8).write(to: url)
    }
}

extension Result {
    var failure: Failure? {
        if case .failure(let value) = self { return value }
        return nil
    }

    var value: Success? {
        if case .success(let value) = self { return value }
        return nil
    }
}

@Suite("Listing folders")
struct ListingTests {
    let disk: Fixture

    init() throws {
        disk = try Fixture()
    }

    @Test("lists the game folder, the accounts and every folder down to history")
    func listsInsideTheRoot() throws {
        let rootNames = try #require(disk.reader.list(disk.root).value).map(\.name)
        #expect(rootNames == ["loose.run", "steam"])
        let accounts = try #require(disk.reader.list(disk.root + "/steam/").value)
        #expect(accounts.map(\.name) == ["12345", "76561190000000001"])
        #expect(accounts.filter { !$0.isDirectory }.isEmpty)
        let saves = try #require(disk.reader.list(disk.account + "/profile1/saves").value).map(\.name)
        #expect(saves == ["current_run.save", "current_run_mp.save", "history", "progress.save"])
        #expect(disk.reader.list(disk.account + "/modded/profile1/saves/history/").value?.map(\.name) == ["1777020000.run"])
    }

    @Test("reports sizes in bytes and times in whole seconds, folders as size 0")
    func entryUnits() throws {
        let entries = try #require(disk.reader.list(disk.history).value)
        let run = try #require(entries.first { $0.name == "1777000000.run" })
        #expect(run.size == 12)
        #expect(!run.isDirectory)
        let attributes = try FileManager.default.attributesOfItem(atPath: disk.history + "/1777000000.run")
        let modified = try #require(attributes[.modificationDate] as? Date)
        #expect(run.mtime == Int(modified.timeIntervalSince1970.rounded(.down)))
        let saves = try #require(disk.reader.list(disk.account + "/profile1/saves").value)
        #expect(saves.first { $0.name == "history" }?.size == 0)
    }

    @Test("lists a link as itself, never as the folder it points to")
    func linksAreNotFolders() throws {
        let entries = try #require(disk.reader.list(disk.account).value)
        let escape = try #require(entries.first { $0.name == "escape" })
        #expect(!escape.isDirectory)
    }

    @Test("refuses every folder outside the game folder", arguments: [
        "/",
        "/Users",
        "/etc",
        "/private/var",
    ])
    func refusesOutside(path: String) {
        #expect(disk.reader.list(path).failure == .outside)
    }

    @Test("refuses the parent folder, a look-alike sibling and the tmp folder around it")
    func refusesNeighbours() {
        #expect(disk.reader.list(disk.base + "/home/Library/Application Support").failure == .outside)
        #expect(disk.reader.list(disk.base + "/home/Library/Application Support/SlayTheSpire2-copy").failure == .outside)
        #expect(disk.reader.list(disk.base).failure == .outside)
    }

    @Test("refuses a folder link that leads out of the game folder")
    func refusesEscapingLink() {
        #expect(disk.reader.list(disk.account + "/escape").failure == .outside)
        #expect(disk.reader.list(disk.account + "/escape/Library").failure == .outside)
    }

    @Test("refuses paths that are not plain absolute paths", arguments: [
        "",
        "relative/steam",
        "~/Library/Application Support/SlayTheSpire2",
        "/x/../etc",
        "/x/./y",
        "/x//y",
        "/x/\u{0}/y",
        "/x/\n",
        "/" + String(repeating: "a", count: SaveFolderPolicy.maxPathBytes),
    ])
    func refusesMalformed(path: String) {
        #expect(disk.reader.list(path).failure == .badPath)
    }

    @Test("refuses .. even when it would land back inside the game folder")
    func refusesDotDotInside() {
        #expect(disk.reader.list(disk.root + "/steam/../steam").failure == .badPath)
        #expect(disk.reader.list(disk.root + "/steam/../../SlayTheSpire2").failure == .badPath)
    }

    @Test("refuses folders deeper than the save layout")
    func refusesTooDeep() {
        #expect(disk.reader.list(disk.root + "/a/b/c/d/e/f/g").failure == .notAllowed)
    }

    @Test("says missing for a folder that is not there")
    func missingFolder() {
        #expect(disk.reader.list(disk.root + "/steam/76561190000000009").failure == .missing)
    }

    @Test("says missing for everything when the game folder itself is not there")
    func missingRoot() {
        let reader = SaveFolderReader(policy: SaveFolderPolicy(root: disk.base + "/nobody/Library/Application Support/SlayTheSpire2"))
        #expect(reader.list(reader.policy.root).failure == .missing)
        #expect(reader.folderState() == .missing)
        #expect(disk.reader.folderState() == .ready)
    }
}

@Suite("Reading files")
struct ReadingTests {
    let disk: Fixture

    init() throws {
        disk = try Fixture()
    }

    @Test("reads finished runs, also from the modded set")
    func readsRuns() {
        #expect(disk.reader.read(disk.history + "/1777000000.run").value == #"{"seed":"A"}"#)
        #expect(disk.reader.read(disk.account + "/modded/profile1/saves/history/1777020000.run").value == #"{"seed":"M"}"#)
    }

    @Test("reads the run in progress, solo and co-op")
    func readsLiveSaves() {
        #expect(disk.reader.read(disk.account + "/profile1/saves/current_run.save").value == #"{"act":1}"#)
        #expect(disk.reader.read(disk.account + "/profile1/saves/current_run_mp.save").value == #"{"act":2}"#)
    }

    @Test("refuses every other file in the account", arguments: [
        "/profile1/saves/progress.save",
        "/profile1/saves/history/1777000000.run.backup",
        "/profile1/saves/history/notes.txt",
    ])
    func refusesOtherFiles(suffix: String) {
        #expect(disk.reader.read(disk.account + suffix).failure == .notAllowed)
    }

    @Test("refuses runs that are not inside a Steam account folder")
    func refusesRunsOutsideAnAccount() {
        #expect(disk.reader.read(disk.root + "/loose.run").failure == .notAllowed)
        #expect(disk.reader.read(disk.root + "/steam/12345/profile1/saves/history/a.run").failure == .notAllowed)
        #expect(disk.reader.read(disk.base + "/home/Library/Application Support/SlayTheSpire2-copy/steam/76561190000000001/x.run").failure == .outside)
    }

    @Test("refuses files outside the game folder", arguments: [
        "/etc/hosts",
        "/etc/passwd",
        "/private/etc/hosts",
    ])
    func refusesSystemFiles(path: String) {
        #expect(disk.reader.read(path).failure == .outside)
    }

    @Test("refuses a .run link that leads out of the game folder")
    func refusesEscapingFileLinks() {
        #expect(disk.reader.read(disk.history + "/outside.run").failure == .outside)
        #expect(disk.reader.read(disk.history + "/hosts.run").failure == .outside)
    }

    @Test("refuses a run reached through a folder link out of the game folder")
    func refusesThroughFolderLink() {
        #expect(disk.reader.read(disk.account + "/escape/secret.run").failure != nil)
        #expect(disk.reader.read(disk.account + "/escape/Library/Application Support/SlayTheSpire2/steam/76561190000000001/profile1/saves/history/1777000000.run").failure == .notAllowed)
    }

    @Test("refuses .. tricks that point a run name at another file")
    func refusesDotDotTricks() {
        #expect(disk.reader.read(disk.history + "/../../../../../../../../etc/hosts").failure == .badPath)
        #expect(disk.reader.read(disk.history + "/../progress.save/../history/1777000000.run").failure == .badPath)
    }

    @Test("refuses a run over 2 MB")
    func refusesTooBig() {
        #expect(disk.reader.read(disk.history + "/big.run").failure == .tooBig)
    }

    @Test("refuses a folder named like a run")
    func refusesFolderNamedRun() throws {
        try FileManager.default.createDirectory(atPath: disk.history + "/folder.run", withIntermediateDirectories: true)
        #expect(disk.reader.read(disk.history + "/folder.run").failure == .notAFile)
    }

    @Test("says missing for a run that is not there")
    func missingRun() {
        #expect(disk.reader.read(disk.history + "/1777999999.run").failure == .missing)
    }

    @Test("never changes a file it reads")
    func readsWithoutWriting() throws {
        let path = disk.history + "/1777000000.run"
        let before = try FileManager.default.attributesOfItem(atPath: path)
        _ = disk.reader.read(path)
        _ = disk.reader.list(disk.history)
        let after = try FileManager.default.attributesOfItem(atPath: path)
        #expect(before[.modificationDate] as? Date == after[.modificationDate] as? Date)
        #expect(before[.size] as? Int == after[.size] as? Int)
    }
}

@Suite("Native messages")
struct EndpointTests {
    let disk: Fixture
    let endpoint: NativeEndpoint

    init() throws {
        disk = try Fixture()
        endpoint = NativeEndpoint(reader: disk.reader)
    }

    @Test("status names the game folder and whether it can be read")
    func status() {
        let reply = endpoint.handle(["v": 1, "op": "status"])
        #expect(reply["ok"] as? Bool == true)
        #expect(reply["root"] as? String == disk.root)
        #expect(reply["state"] as? String == "ready")
    }

    @Test("list answers entries as plain JSON")
    func list() throws {
        let reply = endpoint.handle(["v": 1, "op": "list", "path": disk.account + "/modded/profile1/saves/history/"])
        #expect(reply["ok"] as? Bool == true)
        let entries = try #require(reply["entries"] as? [[String: Any]])
        #expect(entries.count == 1)
        #expect(entries[0]["name"] as? String == "1777020000.run")
        #expect(entries[0]["dir"] as? Bool == false)
        #expect(entries[0]["size"] as? Int == 12)
        let encoded = try JSONSerialization.data(withJSONObject: reply)
        #expect(!encoded.isEmpty)
    }

    @Test("read answers the text, refusals answer a reason")
    func read() {
        #expect(endpoint.handle(["v": 1, "op": "read", "path": disk.history + "/1777000000.run"])["text"] as? String == #"{"seed":"A"}"#)
        let refused = endpoint.handle(["v": 1, "op": "read", "path": "/etc/hosts"])
        #expect(refused["ok"] as? Bool == false)
        #expect(refused["reason"] as? String == "outside")
        #expect(refused["text"] == nil)
    }

    @Test("read-many answers each file in order, refusing the ones that may not be read")
    func readMany() throws {
        let reply = endpoint.handle(["v": 1, "op": "read-many", "paths": [
            disk.history + "/1777000000.run",
            "/etc/hosts",
            disk.account + "/profile1/saves/current_run.save",
            disk.account + "/profile1/saves/progress.save",
            7,
        ] as [Any]])
        #expect(reply["ok"] as? Bool == true)
        let files = try #require(reply["files"] as? [[String: Any]])
        #expect(files.count == 5)
        #expect(files[0]["text"] as? String == #"{"seed":"A"}"#)
        #expect(files[1]["reason"] as? String == "outside")
        #expect(files[1]["text"] == nil)
        #expect(files[2]["text"] as? String == #"{"act":1}"#)
        #expect(files[3]["reason"] as? String == "not-allowed")
        #expect(files[4]["reason"] as? String == "bad-request")
    }

    @Test("read-many refuses an empty list or too many paths")
    func readManyLimits() {
        #expect(endpoint.handle(["v": 1, "op": "read-many", "paths": [String]()])["ok"] as? Bool == false)
        let tooMany = Array(repeating: disk.history + "/1777000000.run", count: NativeEndpoint.maxPathsPerRead + 1)
        #expect(endpoint.handle(["v": 1, "op": "read-many", "paths": tooMany])["ok"] as? Bool == false)
        #expect(endpoint.handle(["v": 1, "op": "read-many", "paths": "x"])["ok"] as? Bool == false)
    }

    /// Messages as JSON text, the way they arrive from the background script.
    @Test("rejects anything that is not a known request", arguments: [
        "null",
        #""status""#,
        #"{"op":"write","path":"/tmp/x"}"#,
        #"{"op":"delete"}"#,
        #"{"op":"read"}"#,
        #"{"op":"read","path":7}"#,
        #"{"op":"list","path":""}"#,
        #"{"v":2,"op":"status"}"#,
    ])
    func rejectsUnknown(json: String) throws {
        let message = try JSONSerialization.jsonObject(with: Data(json.utf8), options: .fragmentsAllowed)
        let reply = endpoint.handle(message)
        #expect(reply["ok"] as? Bool == false)
    }

    @Test("open-app reports whether the app could be opened")
    func openApp() {
        #expect(NativeEndpoint(reader: disk.reader, openApp: { true }).handle(["v": 1, "op": "open-app"])["ok"] as? Bool == true)
        #expect(endpoint.handle(["v": 1, "op": "open-app"])["ok"] as? Bool == false)
    }

    @Test("requires the protocol version on every message", arguments: [
        #"{"op":"status"}"#,
        #"{"v":"1","op":"status"}"#,
        #"{"v":1.5,"op":"status"}"#,
        #"{"v":0,"op":"status"}"#,
    ])
    func requiresVersion(json: String) throws {
        let message = try JSONSerialization.jsonObject(with: Data(json.utf8))
        #expect(endpoint.handle(message)["reason"] as? String == "bad-version")
    }
}

@Suite("The standard game folder")
struct StandardRootTests {
    @Test("is under the real home, not a sandbox container")
    func standardRoot() {
        let root = SaveFolderPolicy.standard().root
        #expect(root.hasSuffix("/Library/Application Support/SlayTheSpire2"))
        #expect(!root.contains("/Library/Containers/"))
    }
}

@Suite("Edges")
struct EdgeTests {
    let disk: Fixture

    init() throws {
        disk = try Fixture()
    }

    @Test("reads a run directly in the account folder, and up to the deepest save layout")
    func readDepthBoundaries() throws {
        try Data("shallow".utf8).write(to: URL(fileURLWithPath: disk.account + "/a.run"))
        #expect(disk.reader.read(disk.account + "/a.run").value == "shallow")
        #expect(disk.reader.read(disk.account + "/modded/profile1/saves/history/1777020000.run").value != nil)
        let deeper = disk.account + "/modded/profile1/saves/history/extra"
        try FileManager.default.createDirectory(atPath: deeper, withIntermediateDirectories: true)
        try Data("deep".utf8).write(to: URL(fileURLWithPath: deeper + "/b.run"))
        #expect(disk.reader.read(deeper + "/b.run").failure == .notAllowed)
        #expect(disk.reader.read(disk.account).failure == .notAllowed)
    }

    @Test("refuses a run path written as a folder, and a file asked for as a folder")
    func slashMismatch() {
        #expect(disk.reader.read(disk.history + "/1777000000.run/").failure == .badPath)
        #expect(disk.reader.list(disk.history + "/1777000000.run").failure == .unreadable)
    }

    @Test("allows a .run link to another run inside the game folder")
    func linkInsideIsFine() throws {
        try FileManager.default.createSymbolicLink(atPath: disk.history + "/alias.run", withDestinationPath: disk.history + "/1777000000.run")
        #expect(disk.reader.read(disk.history + "/alias.run").value == #"{"seed":"A"}"#)
    }

    @Test("refuses a .run link to a save file inside the game folder that may not be read")
    func linkToForbiddenInside() throws {
        try FileManager.default.createSymbolicLink(atPath: disk.history + "/progress.run", withDestinationPath: disk.account + "/profile1/saves/progress.save")
        #expect(disk.reader.read(disk.history + "/progress.run").failure == .outside)
    }

    @Test("refuses a pipe named like a run without hanging")
    func refusesFifo() throws {
        let path = disk.history + "/pipe.run"
        #expect(mkfifo(path, 0o600) == 0)
        #expect(disk.reader.read(path).failure == .notAFile)
    }

    @Test("works when the game folder itself is reached through a link")
    func rootThroughLink() throws {
        let link = disk.base + "/root-link"
        try FileManager.default.createSymbolicLink(atPath: link, withDestinationPath: disk.root)
        let reader = SaveFolderReader(policy: SaveFolderPolicy(root: link))
        #expect(reader.read(link + "/steam/76561190000000001/profile1/saves/history/1777000000.run").value == #"{"seed":"A"}"#)
        #expect(reader.read(link + "/../secret.txt").failure == .badPath)
    }

    @Test("refuses a name that only looks like it ends in .run")
    func lookalikeSuffix() throws {
        let name = "1777000000.run\u{0301}"
        try Data("x".utf8).write(to: URL(fileURLWithPath: disk.history + "/" + name))
        #expect(disk.reader.read(disk.history + "/" + name).failure == .notAllowed)
    }
}
