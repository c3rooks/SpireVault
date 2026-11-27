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
            modifiers: modifiers, path: path, partySize: partySize, party: party, cardPicks: cardPicks)
    }
}

/// A room on the map, one letter per room on the wire.
enum Room: String, Sendable, Hashable {
    case combat = "c", elite = "e", shop = "s", rest = "r", event = "v", chest = "t", boss = "b", unknown = "u"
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
        case relics, deckAtEnd, picks, gameMode, wasAbandoned, isCustom, modifiers, path, partySize, party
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
