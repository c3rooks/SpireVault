import Foundation

/// The ascension tiers and level descriptions, bundled from Web/lib/ascension-info.js.
struct AscensionInfo: Decodable, Sendable {
    struct Tier: Decodable, Sendable {
        let key: String
        let label: String
        let band: [Int]
        let blurb: String
    }

    struct Level: Decodable, Sendable {
        let title: String
        let modifier: String?
        let detail: String
    }

    let tiers: [Tier]
    let levels: [String: Level]

    static let shared: AscensionInfo = {
        guard let url = Bundle.main.url(forResource: "ascension-info", withExtension: "json"),
              let data = try? Data(contentsOf: url),
              let decoded = try? JSONDecoder().decode(AscensionInfo.self, from: data)
        else { return AscensionInfo(tiers: [], levels: [:]) }
        return decoded
    }()

    func tier(for level: Int) -> Tier? { tiers.first { $0.band.count == 2 && $0.band[0] <= level && level <= $0.band[1] } }
    func level(_ n: Int) -> Level? { levels[String(n)] }
}

/// The Ascensions tab's filter (stat-filters.js spire filter).
struct SpireFilter: Equatable, Codable {
    var character = "all"
    var ladder = "standard"   // standard, blitz
    var party = "all"         // all, solo, coop

    static let key = "ascensions.filter"
    static func load() -> SpireFilter { UserDefaults.standard.data(forKey: key).flatMap { try? JSONDecoder().decode(SpireFilter.self, from: $0) } ?? SpireFilter() }
    func save() { UserDefaults.standard.set(try? JSONEncoder().encode(self), forKey: Self.key) }

    /// Falls back to what the history can show (stat-filters.js sanitize).
    func sanitized(_ runs: [Run]) -> SpireFilter {
        var out = self
        if ladder == "blitz", !runs.contains(where: { $0.offLadderMode == "blitz" }) { out.ladder = "standard" }
        let hasCoop = runs.contains(where: \.isCoop)
        if !hasCoop || (out.party == "solo" && !runs.contains { !$0.isCoop }) { out.party = "all" }
        if out.character != "all", !AscensionModel.ladderRuns(runs, ladder: out.ladder, party: out.party).contains(where: { $0.character == out.character }) {
            out.character = "all"
        }
        return out
    }

    /// "Ironclad · Co-op · Blitz", or "" for the default view.
    var label: String {
        [character == "all" ? nil : Names.character(character),
         party == "solo" ? "Solo" : party == "coop" ? "Co-op" : nil,
         ladder == "blitz" ? "Blitz" : nil].compactMap { $0 }.joined(separator: " · ")
    }
}

/// The spire, tiers and breakdown for one filter (script.js buildAscensionsModel).
struct AscensionModel: Sendable {
    struct Row: Sendable, Identifiable {
        let level: Int
        let runs: Int
        let wins: Int
        var id: Int { level }
        var winrate: Double { runs == 0 ? 0 : Double(wins) / Double(runs) }
    }

    struct Climber: Sendable, Identifiable {
        let key: String
        let runs: Int
        let wins: Int
        let streak: Int
        var id: String { key }
        var winrate: Double { runs == 0 ? 0 : Double(wins) / Double(runs) }
    }

    static let cap = 10
    static let blitzTop = 5

    let filter: SpireFilter
    let levels: [Row]
    let peak: Int?
    let hiddenAbove: Int
    let record: (runs: Int, wins: Int)
    let runs: [Run]
    let partyRuns: [Run]

    static func ladderRuns(_ runs: [Run], ladder: String, party: String) -> [Run] {
        runs.filter { run in
            (run.offLadderMode ?? "standard") == ladder
                && (party == "all" || (run.isCoop ? "coop" : "solo") == party)
        }
    }

    init(runs all: [Run], filter raw: SpireFilter) {
        let filter = raw.sanitized(all)
        self.filter = filter
        let partyRuns = Self.ladderRuns(all, ladder: filter.ladder, party: filter.party)
        self.partyRuns = partyRuns
        let runs = filter.character == "all" ? partyRuns : partyRuns.filter { $0.character == filter.character }
        self.runs = runs
        var buckets: [Int: (Int, Int)] = [:]
        for run in runs {
            let level = max(0, min(20, run.ascension))
            buckets[level, default: (0, 0)].0 += 1
            if run.won { buckets[level, default: (0, 0)].1 += 1 }
        }
        let blitz = filter.ladder == "blitz"
        let top = blitz ? max(Self.blitzTop, buckets.keys.max() ?? 0) : Self.cap
        levels = (0...top).map { Row(level: $0, runs: buckets[$0]?.0 ?? 0, wins: buckets[$0]?.1 ?? 0) }
        peak = levels.filter { $0.runs > 0 }.map(\.level).max()
        hiddenAbove = blitz ? 0 : buckets.filter { $0.key > Self.cap }.reduce(0) { $0 + $1.value.0 }
        record = buckets.values.reduce((0, 0)) { ($0.0 + $1.0, $0.1 + $1.1) }
    }

    /// Each climber's record at one level, and who has climbed this ladder but not here.
    func climbers(at level: Int) -> (rows: [Climber], untried: [String]) {
        let here = partyRuns.filter { max(0, min(20, $0.ascension)) == level }
        let keys = Names.roster + Set(partyRuns.map(\.character)).subtracting(Names.roster).sorted()
        let rows: [Climber] = keys.compactMap { key in
            let mine = here.filter { $0.character == key }
            guard !mine.isEmpty else { return nil }
            let counted = mine.filter(\.countsForStreaks).sorted { $0.endedAt > $1.endedAt }
            let streak = counted.prefix(while: \.won).count
            return Climber(key: key, runs: mine.count, wins: mine.filter(\.won).count, streak: streak >= 2 ? streak : 0)
        }
        let untried = rows.isEmpty ? [] : keys.filter { key in
            partyRuns.contains { $0.character == key } && !here.contains { $0.character == key }
        }
        return (rows, untried)
    }
}
