import Foundation
import Testing
@testable import SpireVault

private func climb(_ id: String, _ character: String = "silent", won: Bool = false, asc: Int = 5, daysAgo: Double = 0,
                   mode: String? = "standard", party: Int = 1, seed: String? = nil, abandoned: Bool = false) -> Run {
    Run(id: id, character: character, ascension: asc, floorReached: 20, won: won, playTimeSeconds: 600,
        endedAt: Date(timeIntervalSinceNow: -daysAgo * 86_400), startedAt: nil, seed: seed, killedBy: nil,
        relics: [], deckAtEnd: [], gameMode: mode, wasAbandoned: abandoned, isCustom: false, modifiers: [],
        path: [], partySize: party, party: [], cardPicks: [])
}

@Suite("Runs tab")
struct RunsTests {
    @Test("Filters combine like the site's: outcome, tier, mode, party and search")
    func filters() {
        let runs = [
            climb("1", won: true, asc: 10, seed: "ABC"), climb("2", asc: 2), climb("3", asc: 9, mode: "blitz"),
            climb("4", "ironclad", party: 2), climb("5", abandoned: true),
        ]
        var filter = RunFilter()
        filter.outcome = "wins"
        #expect(RunsLogic.apply(runs, filter: filter, range: nil).map(\.id) == ["1"])
        filter = RunFilter(); filter.tier = "master"
        #expect(RunsLogic.apply(runs, filter: filter, range: nil).map(\.id) == ["1"])
        filter = RunFilter(); filter.tier = "early"
        #expect(RunsLogic.apply(runs, filter: filter, range: nil).map(\.id) == ["2"])
        filter = RunFilter(); filter.party = "coop"
        #expect(RunsLogic.apply(runs, filter: filter, range: nil).map(\.id) == ["4"])
        filter = RunFilter(); filter.search = "abc"
        #expect(RunsLogic.apply(runs, filter: filter, range: nil).map(\.id) == ["1"])
        filter = RunFilter(); filter.outcome = "losses"
        #expect(RunsLogic.apply(runs, filter: filter, range: nil).count == 4)
    }

    @Test("Day dividers read Today, Yesterday, This week, Last week, then the month")
    func groups() {
        #expect(RunsLogic.group(climb("a", daysAgo: 0)) == "Today")
        #expect(RunsLogic.group(climb("b", daysAgo: 1)) == "Yesterday")
        #expect(RunsLogic.group(climb("c", daysAgo: 4)) == "This week")
        #expect(RunsLogic.group(climb("d", daysAgo: 10)) == "Last week")
    }

    @Test("The fate line and the stamp follow the result")
    func fate() {
        #expect(RunsLogic.fate(climb("w", won: true)) == "Conquered the Spire in 10m")
        #expect(RunsLogic.fate(climb("a", abandoned: true)) == "Abandoned on floor 20")
        #expect(RunsLogic.fate(climb("l")) == "Fell on floor 20")
        #expect(RunsLogic.playTime(3900) == "1h 5m")
    }

    @Test("The deck groups by id and puts Strike and Defend last")
    func deck() {
        let groups = RunsLogic.deck(["strike_silent", "neutralize", "strike_silent", "neutralize+1", "defend_silent"])
        #expect(groups.map(\.raw) == ["neutralize", "neutralize+1", "strike_silent", "defend_silent"])
        #expect(groups.first { $0.raw == "strike_silent" }?.count == 2)
    }

    @Test("Card and boss names resolve the site's way")
    func names() {
        #expect(Names.card("strike_ironclad") == "Strike")
        #expect(Names.boss("ENCOUNTER.KAISER_CRAB") == "Kaiser Crab")
        #expect(Names.boss("architect") == "The Architect")
    }

    @Test("Act summaries count rooms in the site's order")
    func acts() {
        let nodes = [Room.combat, .combat, .elite, .boss, .unknown].enumerated().map { PathNode(floor: $0.offset + 1, room: $0.element, key: nil) }
        #expect(RunsLogic.actSummary(nodes) == "2 enemies · 1 elite · 1 boss")
    }
}

@Suite("The game's Run History icons on the path")
struct RoomArtTests {
    /// Web/lib/run-history-icons.js, which the site's run pages use.
    private static let webIcons = URL(fileURLWithPath: #filePath)
        .deletingLastPathComponent().deletingLastPathComponent().deletingLastPathComponent()
        .appendingPathComponent("Web/lib/run-history-icons.js")

    @Test("Each room gets the game's icon and name, Ancients and bosses by name, a \"?\" room by what it held")
    func picksIcons() throws {
        let json = #"{"runs":[{"id":"r1","character":"ironclad","path":["vcrcb","rv"],"rooms":"1:neow;4:unknown_monster;5:kaiser_crab_boss;7:tezcatara"}]}"#
        let run = try #require(try JSONDecoder().decode(RunCopy.self, from: Data(json.utf8)).runs.first)
        let art = run.acts.flatMap { $0 }.map(\.art)
        #expect(art.map(\.key) == ["neow", "monster", "rest_site", "unknown_monster", "kaiser_crab_boss", "rest_site", "tezcatara"])
        #expect(art.map(\.label) == ["Ancient: Neow", "Enemy", "Rest", "Unknown: Enemy", "Boss: Kaiser Crab", "Rest", "Ancient: Tezcatara"])
        #expect(run.acts.map { $0.map(\.floor) } == [[1, 2, 3, 4, 5], [6, 7]])
        #expect(RunsLogic.actSummary(run.acts[0]) == "2 enemies · 1 rest · 1 ancient · 1 boss")
        #expect(art[0].url.absoluteString.hasSuffix("/assets/sts2/run-history-v1/neow.webp"))
    }

    @Test("A key that doesn't fit its room is ignored, and rooms without keys get their type's icon")
    func ignoresMisfits() {
        let rooms = RoomArt.parseRooms("2:kaiser_crab_boss;3:unknown_shop;x:neow;4:BAD;5:the_architect")
        #expect(rooms == [2: "kaiser_crab_boss", 3: "unknown_shop", 5: "the_architect"])
        #expect(!RoomArt.fits(.combat, "kaiser_crab_boss"))
        #expect(!RoomArt.fits(.combat, "unknown_shop"))
        #expect(RoomArt.fits(.shop, "unknown_shop"))
        #expect(!RoomArt.fits(.unknown, "neow"))
        #expect(RoomArt.of(.chest, key: nil).key == "treasure")
        #expect(RoomArt.of(.unknown, key: nil).key == "event")
        #expect(RoomArt.of(.boss, key: nil).label == "Boss")
        // An Ancient the icon set lacks keeps its name on the plain Ancient icon.
        #expect(RoomArt.of(.event, key: "the_architect") == RoomArt(key: "ancient", label: "Ancient: The Architect", kind: "ancient"))
    }

    @Test("The icon set and names match the website's run-history-icons.js, and every icon is on the site")
    func matchesWebsite() throws {
        let js = try String(contentsOf: Self.webIcons, encoding: .utf8)
        func list(_ pattern: String) throws -> String {
            let regex = try NSRegularExpression(pattern: pattern)
            let match = try #require(regex.firstMatch(in: js, range: NSRange(js.startIndex..., in: js)))
            return String(js[Range(match.range(at: 1), in: js)!])
        }
        let icons = try JSONDecoder().decode([String].self, from: Data(("[" + list(#"icons: Object\.freeze\(new Set\(\[([^\]]*)\]"#) + "]").utf8))
        #expect(Set(icons) == RoomArt.icons)
        for (name, table) in [("rooms", RoomArt.roomNames), ("ancients", RoomArt.ancients), ("bosses", RoomArt.bosses)] {
            let dict = try JSONDecoder().decode([String: String].self, from: Data(("{" + list(name + #": Object\.freeze\(\{([^}]*)\}"#) + "}").utf8))
            #expect(dict == table, "\(name) differs from run-history-icons.js")
        }
        let dir = Self.webIcons.deletingLastPathComponent().deletingLastPathComponent().appendingPathComponent("assets/sts2/run-history-v1")
        for icon in RoomArt.icons {
            #expect(FileManager.default.fileExists(atPath: dir.appendingPathComponent("\(icon).webp").path), "\(icon).webp missing")
        }
    }
}
