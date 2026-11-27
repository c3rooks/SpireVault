import Foundation

/// Totals, per-character and per-relic buckets over a player's climbs.
///
/// A port of `Web/lib/stats-engine.js` (`summarize`), so the app and the site
/// print the same numbers. Every run counts here: abandoned climbs are
/// losses, and custom, daily, co-op, Blitz and Dread climbs are all in.
struct Report: Sendable {
    struct CharacterBucket: Sendable, Hashable {
        let key: String
        let runs: Int
        let wins: Int
        var winrate: Double { runs == 0 ? 0 : Double(wins) / Double(runs) }
    }

    struct RelicBucket: Sendable, Hashable {
        let id: String
        let runs: Int
        let wins: Int
        var winrate: Double { runs == 0 ? 0 : Double(wins) / Double(runs) }
        var wilson: Double { Stats.wilsonLowerBound(wins: wins, runs: runs) }
    }

    let totalRuns: Int
    let totalWins: Int
    /// Most played first, then most wins; ties keep the order first seen.
    let byCharacter: [CharacterBucket]
    /// Climbs per ascension level, standard ladder only (no Blitz or Dread).
    let byAscension: [Int: Int]
    /// Relics in at least 3 climbs, ranked by Wilson lower bound (top 15).
    let byRelic: [RelicBucket]

    var overallWinrate: Double { totalRuns == 0 ? 0 : Double(totalWins) / Double(totalRuns) }

    static let relicMinSample = 3
    static let relicTopN = 15

    init(runs: [Run]) {
        totalRuns = runs.count
        totalWins = runs.filter(\.won).count

        var order: [String] = []
        var chars: [String: (runs: Int, wins: Int)] = [:]
        var asc: [Int: Int] = [:]
        var relicOrder: [String] = []
        var relics: [String: (runs: Int, wins: Int)] = [:]
        for run in runs {
            if chars[run.character] == nil { order.append(run.character) }
            chars[run.character, default: (0, 0)].runs += 1
            if run.won { chars[run.character, default: (0, 0)].wins += 1 }
            if run.isLadder { asc[run.ascension, default: 0] += 1 }
            for relic in Set(run.relics) {
                if relics[relic] == nil { relicOrder.append(relic) }
                relics[relic, default: (0, 0)].runs += 1
                if run.won { relics[relic, default: (0, 0)].wins += 1 }
            }
        }
        byCharacter = order.enumerated()
            .map { (index: $0.offset, bucket: CharacterBucket(key: $0.element, runs: chars[$0.element]?.runs ?? 0, wins: chars[$0.element]?.wins ?? 0)) }
            .sorted { a, b in
                if a.bucket.runs != b.bucket.runs { return a.bucket.runs > b.bucket.runs }
                if a.bucket.wins != b.bucket.wins { return a.bucket.wins > b.bucket.wins }
                return a.index < b.index
            }
            .map(\.bucket)
        byAscension = asc
        // Swift's sort is not stable; the index keeps the site's order on full ties.
        byRelic = relicOrder
            .compactMap { id -> RelicBucket? in
                guard let tally = relics[id], tally.runs >= Self.relicMinSample else { return nil }
                return RelicBucket(id: id, runs: tally.runs, wins: tally.wins)
            }
            .enumerated()
            .sorted { a, b in
                if a.element.wilson != b.element.wilson { return a.element.wilson > b.element.wilson }
                if a.element.winrate != b.element.winrate { return a.element.winrate > b.element.winrate }
                if a.element.runs != b.element.runs { return a.element.runs > b.element.runs }
                return a.offset < b.offset
            }
            .prefix(Self.relicTopN)
            .map(\.element)
    }

    /// The highest ascension with any standard-ladder climb, or nil.
    var highestAscension: (level: Int, runs: Int)? {
        byAscension.filter { $0.value > 0 }.max { $0.key < $1.key }.map { (level: $0.key, runs: $0.value) }
    }
}

/// Small shared rules from the site's stats code.
enum Stats {
    static let wilsonZ = 1.96

    /// Lower bound of the 95% Wilson interval (stats-engine.js wilsonLowerBound).
    static func wilsonLowerBound(wins: Int, runs: Int) -> Double {
        guard runs > 0 else { return 0 }
        let n = Double(runs), p = Double(wins) / n, z2 = wilsonZ * wilsonZ
        let denom = 1 + z2 / n
        let center = p + z2 / (2 * n)
        let margin = wilsonZ * ((p * (1 - p) + z2 / (4 * n)) / n).squareRoot()
        return max(0, (center - margin) / denom)
    }

    /// JavaScript's Math.round: halves go up.
    static func jsRound(_ value: Double) -> Int { Int((value + 0.5).rounded(.down)) }

    /// "{n} noun" or "{n} nouns" (the site's plural()).
    static func plural(_ count: Int, _ noun: String) -> String { "\(count) \(noun)\(count == 1 ? "" : "s")" }

    /// One decimal, as JavaScript's toFixed(1) prints it.
    static func fixed(_ value: Double, _ digits: Int = 1) -> String {
        value.isFinite ? String(format: "%.\(digits)f", value) : "0"
    }

    /// " at A9", " at base ascension", " in Blitz A2", " in Dread" (script.js ascAtPhrase).
    static func ascAtPhrase(_ run: Run) -> String {
        switch run.offLadderMode {
        case "dread": return " in Dread"
        case "blitz": return " in Blitz A\(run.ascension)"
        default: return run.ascension > 0 ? " at A\(run.ascension)" : " at base ascension"
        }
    }

    /// "A9", "Blitz A2", "Dread" (script.js runAscText).
    static func ascText(_ run: Run) -> String {
        switch run.offLadderMode {
        case "dread": return "Dread"
        case "blitz": return "Blitz A\(run.ascension)"
        default: return "A\(run.ascension)"
        }
    }

    /// Minutes and seconds; minutes never roll into hours ("75:03").
    static func playTimeStrict(_ seconds: Int) -> String {
        String(format: "%d:%02d", seconds / 60, seconds % 60)
    }
}
