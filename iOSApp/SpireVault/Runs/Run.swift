import Foundation

/// One climb, as the player's account copy stores it (`GET /runs`).
///
/// The wire format is written by `Web/lib/cloud-run-wire.js` (`toWire`) and
/// kept by the Worker (`Backend/src/runs.ts`). Fields an older copy lacks
/// decode as empty, never as an error, so one odd record can't blank the app.
struct Run: Identifiable, Hashable, Sendable {
    let id: String
    let character: String
    let ascension: Int
    let floorReached: Int
    let won: Bool
    let playTimeSeconds: Int
    let endedAt: Date
    let startedAt: Date?
    let seed: String?
    let killedBy: String?
    let relics: [String]
    let deckAtEnd: [String]
    let gameMode: String?
    let wasAbandoned: Bool
    let isCustom: Bool
    let modifiers: [String]
    /// Rooms walked, one entry per act ("c" combat, "e" elite, ... see `Room`).
    let path: [[Room]]
    let partySize: Int
    let party: [String?]
    let cardPicks: [CardPick]
    /// The rooms the path's letters can't tell, by floor: an Ancient ("neow"),
    /// a boss ("kaiser_crab_boss") or what a "?" room held ("unknown_monster").
    /// Wire field `rooms`, `floor:key` pairs joined by ";" (cloud-run-wire.js `roomsToWire`).
    var roomKeys: [Int: String] = [:]

    var isCoop: Bool { partySize > 1 }
    /// Daily climbs and Custom Runs stay out of win streaks (the site's rule,
    /// `Web/lib/stat-filters.js` countsTowardStreak).
    var countsForStreaks: Bool { !isCustom && gameMode != "custom" && gameMode != "daily" }
    /// Blitz and Dread climb off the ascension ladder (stats-engine.js offLadderMode).
    var offLadderMode: String? {
        guard let mode = gameMode else { return nil }
        if mode.contains("blitz") { return "blitz" }
        if mode.contains("dread") { return "dread" }
        return nil
    }
    var isLadder: Bool { offLadderMode == nil }
}

extension Run {
    /// The same climb, its dates moved by `seconds` (sample climbs).
    func shifted(by seconds: TimeInterval) -> Run {
        Run(id: id, character: character, ascension: ascension, floorReached: floorReached, won: won,
            playTimeSeconds: playTimeSeconds, endedAt: endedAt.addingTimeInterval(seconds),
            startedAt: startedAt?.addingTimeInterval(seconds), seed: seed, killedBy: killedBy, relics: relics,
            deckAtEnd: deckAtEnd, gameMode: gameMode, wasAbandoned: wasAbandoned, isCustom: isCustom,
            modifiers: modifiers, path: path, partySize: partySize, party: party, cardPicks: cardPicks, roomKeys: roomKeys)
    }
}

/// A room on the map, one letter per room on the wire.
enum Room: String, Sendable, Hashable {
    case combat = "c", elite = "e", shop = "s", rest = "r", event = "v", chest = "t", boss = "b", unknown = "u"
}

/// One room of a run's path: its floor, its type and, when the save named it,
/// the game's own key for it (see `Run.roomKeys`).
struct PathNode: Hashable, Sendable {
    let floor: Int
    let room: Room
    let key: String?
    var art: RoomArt { RoomArt.of(room, key: key) }
}

extension Run {
    /// The path act by act, floors counted from 1 across the acts, each room
    /// with its key from `roomKeys` when the key fits that room.
    var acts: [[PathNode]] {
        var floor = 0
        return path.map { act in
            act.map { room in
                floor += 1
                let key = roomKeys[floor].flatMap { RoomArt.fits(room, $0) ? $0 : nil }
                return PathNode(floor: floor, room: room, key: key)
            }
        }
    }
}

/// The game's own Run History room icons, chosen the way the website chooses
/// them (`Web/lib/run-history-icons.js`, written by
/// `scripts/build-run-history-icons.mjs`). The icons load from the site's
/// `assets/sts2/run-history-v1/`. Keep these tables in step with that file;
/// `RoomArtTests` reads it and fails when they drift apart.
struct RoomArt: Hashable, Sendable {
    /// Icon file name without ".webp": "monster", "rest_site", "kaiser_crab_boss", "neow".
    let key: String
    /// "Enemy", "Boss: Kaiser Crab", "Ancient: Neow", "Unknown: Enemy".
    let label: String
    /// What the room counts as in an act's summary: combat, elite, shop, rest,
    /// event, chest, ancient, boss or unknown.
    let kind: String

    var url: URL { AppConfig.assetOrigin.appendingPathComponent("assets/sts2/run-history-v1/\(key).webp") }

    static let icons: Set<String> = ["aeonglass_boss", "ancient", "boss", "ceremonial_beast_boss", "darv", "doormaker_boss", "elite", "event", "kaiser_crab_boss", "knowledge_demon_boss", "lagavulin_matriarch_boss", "monster", "neow", "nonupeipe", "orobas", "pael", "queen_boss", "rest_site", "shop", "soul_fysh_boss", "tanx", "test_subject_boss", "tezcatara", "the_insatiable_boss", "the_kin_boss", "treasure", "unknown_elite", "unknown_monster", "unknown_shop", "unknown_treasure", "vakuu", "vantom_boss", "waterfall_giant_boss"]
    static let roomNames: [String: String] = ["monster": "Enemy", "elite": "Elite", "shop": "Merchant", "rest_site": "Rest", "treasure": "Treasure", "event": "Unknown", "ancient": "Ancient", "boss": "Boss"]
    static let ancients: [String: String] = ["darv": "Darv", "neow": "Neow", "nonupeipe": "Nonupeipe", "orobas": "Orobas", "pael": "Pael", "tanx": "Tanx", "tezcatara": "Tezcatara", "the_architect": "The Architect", "vakuu": "Vakuu"]
    static let bosses: [String: String] = ["aeonglass_boss": "Aeonglass", "ceremonial_beast_boss": "Ceremonial Beast", "kaiser_crab_boss": "Kaiser Crab", "knowledge_demon_boss": "Knowledge Demon", "lagavulin_matriarch_boss": "Lagavulin Matriarch", "queen_boss": "Queen", "soul_fysh_boss": "Soul Fysh", "test_subject_boss": "Test Subject", "the_insatiable_boss": "The Insatiable", "the_kin_boss": "The Kin", "vantom_boss": "Vantom", "waterfall_giant_boss": "Waterfall Giant", "doormaker_boss": "Doormaker"]

    /// A room's type as the site names it.
    static func typeName(_ room: Room) -> String {
        switch room {
        case .combat: return "combat"
        case .elite: return "elite"
        case .shop: return "shop"
        case .rest: return "rest"
        case .event: return "event"
        case .chest: return "chest"
        case .boss: return "boss"
        case .unknown: return "unknown"
        }
    }

    /// The key a room's type already implies (cloud-run-wire.js IMPLIED_ROOM).
    private static func implied(_ room: Room) -> String? {
        switch room {
        case .combat: return "monster"
        case .elite: return "elite"
        case .shop: return "shop"
        case .rest: return "rest_site"
        case .event: return "event"
        case .chest: return "treasure"
        case .boss: return "boss"
        case .unknown: return nil
        }
    }

    /// The icon for a room the save did not name.
    private static func typeIcon(_ room: Room) -> String { implied(room) ?? "event" }

    /// A "?" room's icon and the room it turned out to be.
    private static let unknownHeld = ["unknown_monster": "monster", "unknown_elite": "elite", "unknown_shop": "shop", "unknown_treasure": "treasure"]

    /// Lower-case letters, digits and "_", 1 to 48 of them.
    static func isKey(_ text: String) -> Bool {
        (1...48).contains(text.count) && text.unicodeScalars.allSatisfy { ("a"..."z").contains($0) || ("0"..."9").contains($0) || $0 == "_" }
    }

    /// Whether a key can belong to a room of this type, so a key read against
    /// the wrong room never lands on it (cloud-run-wire.js `roomFits`).
    static func fits(_ room: Room, _ key: String) -> Bool {
        guard isKey(key) else { return false }
        if room == .boss { return key == "boss" || key.hasSuffix("_boss") }
        if key.hasPrefix("unknown_") { return implied(room) == String(key.dropFirst("unknown_".count)) }
        if room == .event { return !key.hasSuffix("_boss") }
        return implied(room) == key
    }

    /// `floor:key;floor:key` -> floor to key. Bad pairs are skipped.
    static func parseRooms(_ text: String?) -> [Int: String] {
        guard let text, !text.isEmpty, text.count <= 2000 else { return [:] }
        var rooms: [Int: String] = [:]
        for pair in text.split(separator: ";") {
            let parts = pair.split(separator: ":", maxSplits: 1).map(String.init)
            guard parts.count == 2, (1...3).contains(parts[0].count), let floor = Int(parts[0]), floor >= 1, isKey(parts[1]) else { continue }
            rooms[floor] = parts[1]
        }
        return rooms
    }

    private static func titleCase(_ id: String) -> String {
        id.split(separator: "_").map { $0.prefix(1).uppercased() + $0.dropFirst() }.joined(separator: " ")
    }

    /// The icon, name and kind for one room (run-history-icons.js `roomArt`).
    static func of(_ room: Room, key: String?) -> RoomArt {
        let type = typeName(room)
        let k = key.flatMap { isKey($0) ? $0 : nil } ?? ""
        let names = roomNames
        if room == .boss {
            let name = !k.isEmpty && k != "boss" ? bosses[k] ?? titleCase(k.hasSuffix("_boss") ? String(k.dropLast("_boss".count)) : k) : ""
            return RoomArt(key: icons.contains(k) ? k : "boss", label: name.isEmpty ? names["boss"]! : "\(names["boss"]!): \(name)", kind: "boss")
        }
        if let held = unknownHeld[k], icons.contains(k) {
            return RoomArt(key: k, label: "\(names["event"]!): \(names[held]!)", kind: type)
        }
        if let name = names[k], icons.contains(k) {
            return RoomArt(key: k, label: name, kind: k == "ancient" ? "ancient" : type)
        }
        if !k.isEmpty && room == .event {
            let name = ancients[k] ?? titleCase(k)
            return RoomArt(key: icons.contains(k) ? k : "ancient", label: "\(names["ancient"]!): \(name)", kind: "ancient")
        }
        let icon = typeIcon(room)
        return RoomArt(key: icon, label: names[icon] ?? "Unknown", kind: type)
    }
}

/// One card reward screen: what was taken (nil = skipped) and what was passed over.
struct CardPick: Hashable, Sendable {
    let floor: Int
    let picked: String?
    let skipped: [String]
}

// MARK: - Decoding the wire format

extension Run: Decodable {
    private enum Key: String, CodingKey {
        case id, character, ascension, floorReached, won, playTimeSeconds, endedAt, startedAt, seed, killedBy
        case relics, deckAtEnd, picks, gameMode, wasAbandoned, isCustom, modifiers, path, partySize, party, rooms
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: Key.self)
        id = try c.decode(String.self, forKey: .id)
        character = (try? c.decode(String.self, forKey: .character)) ?? ""
        ascension = (try? c.decode(Int.self, forKey: .ascension)) ?? 0
        floorReached = (try? c.decode(Int.self, forKey: .floorReached)) ?? 0
        won = (try? c.decode(Bool.self, forKey: .won)) ?? false
        playTimeSeconds = Int((try? c.decode(Double.self, forKey: .playTimeSeconds)) ?? 0)
        endedAt = WireDate.parse(try? c.decode(String.self, forKey: .endedAt)) ?? .distantPast
        startedAt = WireDate.parse(try? c.decode(String.self, forKey: .startedAt))
        seed = try? c.decode(String.self, forKey: .seed)
        killedBy = try? c.decode(String.self, forKey: .killedBy)
        relics = (try? c.decode([String].self, forKey: .relics)) ?? []
        deckAtEnd = (try? c.decode([String].self, forKey: .deckAtEnd)) ?? []
        gameMode = (try? c.decode(String.self, forKey: .gameMode))?.lowercased()
        wasAbandoned = (try? c.decode(Bool.self, forKey: .wasAbandoned)) ?? false
        isCustom = (try? c.decode(Bool.self, forKey: .isCustom)) ?? false
        modifiers = (try? c.decode([String].self, forKey: .modifiers)) ?? []
        path = ((try? c.decode([String].self, forKey: .path)) ?? []).map { act in act.map { Room(rawValue: String($0)) ?? .unknown } }
        let size = (try? c.decode(Int.self, forKey: .partySize)) ?? 1
        partySize = max(1, min(8, size))
        party = (try? c.decode([String?].self, forKey: .party)) ?? []
        cardPicks = CardPick.parse(try? c.decode(String.self, forKey: .picks))
        roomKeys = RoomArt.parseRooms(try? c.decode(String.self, forKey: .rooms))
    }
}

extension CardPick {
    /// `floor:picked|skipped,skipped;floor:...` (cloud-run-wire.js `picksToWire`).
    static func parse(_ text: String?) -> [CardPick] {
        guard let text, !text.isEmpty else { return [] }
        return text.split(separator: ";").compactMap { screen in
            guard let colon = screen.firstIndex(of: ":"),
                  let bar = screen[colon...].firstIndex(of: "|") else { return nil }
            let floor = Int(screen[..<colon]) ?? 0
            let picked = String(screen[screen.index(after: colon)..<bar]).removingPercentEncoding
            let skipped = screen[screen.index(after: bar)...].split(separator: ",").compactMap { String($0).removingPercentEncoding }
            let pick = picked.flatMap { $0.isEmpty ? nil : $0 }
            if pick == nil && skipped.isEmpty { return nil }
            return CardPick(floor: floor, picked: pick, skipped: skipped)
        }
    }
}

/// ISO dates as the wire writes them ("2026-11-24T17:40:53.000Z"), with or
/// without the fraction.
enum WireDate {
    static func parse(_ text: String?) -> Date? {
        guard let text, !text.isEmpty else { return nil }
        if let date = try? Date(text, strategy: Date.ISO8601FormatStyle(includingFractionalSeconds: true)) { return date }
        return try? Date(text, strategy: Date.ISO8601FormatStyle())
    }
}

/// The account copy as `GET /runs` answers it. A record that can't be read
/// is skipped rather than failing the whole copy.
struct RunCopy: Decodable, Sendable {
    let runs: [Run]

    private enum Key: String, CodingKey { case runs }
    /// Reads past one element of any shape, so the list moves on.
    private struct Skip: Decodable {
        init(from decoder: Decoder) throws { _ = try? decoder.singleValueContainer() }
    }

    init(runs: [Run]) { self.runs = runs }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: Key.self)
        guard var list = try? c.nestedUnkeyedContainer(forKey: .runs) else {
            runs = []
            return
        }
        var read: [Run] = []
        while !list.isAtEnd {
            if let run = try? list.decode(Run.self) { read.append(run) } else { _ = try? list.decode(Skip.self) }
        }
        runs = read
    }
}
