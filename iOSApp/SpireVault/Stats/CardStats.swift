import Foundation

/// How a stat compares with the player's own win rate (script.js winrateTone).
enum Tone: Sendable {
    case proven, above, below

    static func of(winrate: Double, lowerBound: Double, baseline: Double) -> Tone {
        if lowerBound > baseline { return .proven }
        if winrate > baseline { return .above }
        return .below
    }
}

/// Card picks across every climb (Web/lib/stats-engine.js cardPickStats).
struct CardStats: Sendable {
    struct Picked: Sendable, Identifiable {
        let key: String
        let picks: Int
        let wins: Int
        let offered: Int
        var id: String { key }
        var winrate: Double { picks == 0 ? 0 : Double(wins) / Double(picks) }
        var pickRate: Double { min(1, Double(picks) / Double(max(offered, 1))) }
        var lowerBound: Double { Stats.wilsonLowerBound(wins: wins, runs: picks) }
        var lowSample: Bool { picks < CardStats.lowSample }
    }

    struct Skipped: Sendable, Identifiable {
        let key: String
        let offered: Int
        let picks: Int
        var id: String { key }
        var pickRate: Double { offered == 0 ? 0 : Double(picks) / Double(offered) }
    }

    static let minSample = 3
    static let topN = 15
    static let lowSample = 10

    let picked: [Picked]
    let skipped: [Skipped]
    let anyPicks: Bool

    init(runs: [Run]) {
        var offered: [String: Int] = [:], picks: [String: Int] = [:], wins: [String: Int] = [:]
        var any = false
        for run in runs {
            for pick in run.cardPicks {
                any = true
                let offer = Set((pick.picked.map { [$0] } ?? []) + pick.skipped)
                for card in offer { offered[card, default: 0] += 1 }
                if let card = pick.picked, !card.isEmpty {
                    picks[card, default: 0] += 1
                    if run.won { wins[card, default: 0] += 1 }
                }
            }
        }
        anyPicks = any
        picked = picks.filter { $0.value >= Self.minSample }
            .map { Picked(key: $0.key, picks: $0.value, wins: wins[$0.key] ?? 0, offered: offered[$0.key] ?? $0.value) }
            .sorted { a, b in
                if a.picks != b.picks { return a.picks > b.picks }
                if a.winrate != b.winrate { return a.winrate > b.winrate }
                return a.key.unicodeScalars.lexicographicallyPrecedes(b.key.unicodeScalars)
            }
            .prefix(Self.topN).map { $0 }
        skipped = offered.filter { $0.value >= Self.minSample && Double(picks[$0.key] ?? 0) / Double($0.value) < 0.5 }
            .map { Skipped(key: $0.key, offered: $0.value, picks: picks[$0.key] ?? 0) }
            .sorted { a, b in
                if a.pickRate != b.pickRate { return a.pickRate < b.pickRate }
                if a.offered != b.offered { return a.offered > b.offered }
                return a.key.unicodeScalars.lexicographicallyPrecedes(b.key.unicodeScalars)
            }
            .prefix(Self.topN).map { $0 }
    }

    /// The card's class chip: the first token of its labels.json key ("Silent", "Colorless").
    static func classKey(_ card: String) -> String? {
        let key = Names.cardKey(card) ?? card.lowercased()
        let first = key.split(separator: "_").map(String.init).first { Names.classTokens.contains($0) }
        return first
    }
}
