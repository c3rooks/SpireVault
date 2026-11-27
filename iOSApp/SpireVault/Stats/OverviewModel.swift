import Foundation

/// Everything the Overview shows, computed once per set of climbs.
/// Ports the site's widget models (Web/lib/ui/overview/registry.js,
/// widgets-more.js and the script.js helpers they call).
struct OverviewModel: Sendable {
    struct Torch: Sendable, Hashable { let won: Bool; let id: String }

    struct Visit: Sendable {
        let fresh: Int
        let sinceVisit: Bool
        let weekRuns: Int
        let weekWins: Int
        let bestWin: Run?
    }

    struct WinRate: Sendable {
        let total: Int
        let wins: Int
        let winratePct: Double
        let best: (key: String, winratePct: Double, runs: Int)?
        let highest: (level: Int, runs: Int)?
        let averageAscension: String
        /// The newest 20, oldest first.
        let recent: [(won: Bool, abandoned: Bool)]
        let lastTen: (wins: Int, count: Int)
    }

    struct CharacterRow: Sendable, Identifiable, Hashable {
        let key: String
        let runs: Int
        let wins: Int
        let winratePct: Double
        let streak: Int
        var id: String { key }
    }

    struct Trend: Sendable {
        let values: [Double]
        let window: Int
        let lifetime: Double
    }

    struct FloorBin: Sendable, Identifiable {
        let label: String
        let wins: Int
        let losses: Int
        var id: String { label }
    }

    let runs: [Run]
    let report: Report
    let hand: [HandCard]
    let torches: [Torch]
    let visit: Visit?
    let winRate: WinRate
    let characters: [CharacterRow]
    let trend: Trend?
    let floors: [FloorBin]?
    let relics: [Report.RelicBucket]

    static let torchRuns = 10
    static let recentPathRuns = 20
    static let bestCharacterMinRuns = 3
    static let minChartRuns = 5
    static let maxFloorBins = 30
    static let streakShownFrom = 2

    /// `runs` newest first. `lastVisit` is when the player last left the app.
    init(runs: [Run], lastVisit: Date?, lastVisitRuns: Int, now: Date = Date()) {
        self.runs = runs
        let report = Report(runs: runs)
        self.report = report
        hand = HandModel.cards(runs, now: now)
        torches = runs.prefix(Self.torchRuns).reversed().map { Torch(won: $0.won, id: $0.id) }
        visit = Self.visit(runs, lastVisit: lastVisit, lastVisitRuns: lastVisitRuns, now: now)
        winRate = Self.winRate(runs, report: report)
        characters = Self.characterRows(runs, report: report)
        trend = Self.trend(runs)
        floors = Self.floors(runs)
        relics = Array(report.byRelic.prefix(6))
    }

    /// "54% win rate · your form and streaks below"
    var subtitle: String { "\(Stats.fixed(report.overallWinrate * 100, 0))% win rate · your form and streaks below" }

    /// "Last run won" / "Last 10 runs · 6 won"
    var torchCaption: (lead: String, result: String) {
        let wins = torches.filter(\.won).count
        if torches.count == 1 { return ("Last run", wins == 1 ? "won" : "lost") }
        return ("Last \(torches.count) runs", "\(wins) won")
    }

    // MARK: Builders

    static func visit(_ runs: [Run], lastVisit: Date?, lastVisitRuns: Int, now: Date) -> Visit? {
        guard !runs.isEmpty else { return nil }
        let newRuns = lastVisit.map { stamp in runs.filter { $0.endedAt > stamp }.count } ?? 0
        let sinceSession = newRuns == 0 && lastVisitRuns > 0 && runs.count > lastVisitRuns ? runs.count - lastVisitRuns : 0
        let week = runs.filter { max(0, now.timeIntervalSince($0.endedAt)) < HandModel.week }
        let wins = week.filter(\.won)
        // Highest ascension among this week's ladder wins; the newest wins ties.
        let best = wins.filter(\.isLadder).reduce(Run?.none) { best, run in
            guard let best else { return run }
            return run.ascension > best.ascension ? run : best
        }
        if newRuns == 0 && sinceSession == 0 && week.isEmpty { return nil }
        return Visit(fresh: newRuns > 0 ? newRuns : sinceSession, sinceVisit: newRuns > 0, weekRuns: week.count, weekWins: wins.count, bestWin: best)
    }

    static func winRate(_ runs: [Run], report: Report) -> WinRate {
        let qualified = report.byCharacter.enumerated().filter { $0.element.runs >= bestCharacterMinRuns }
            .sorted { a, b in a.element.winrate != b.element.winrate ? a.element.winrate > b.element.winrate : a.offset < b.offset }
            .map(\.element)
        let bestBucket = qualified.first ?? report.byCharacter.first
        let ladder = runs.filter(\.isLadder)
        let average = ladder.isEmpty ? "—" : Stats.fixed(Double(ladder.map(\.ascension).reduce(0, +)) / Double(ladder.count))
        let lastTen = runs.prefix(10)
        return WinRate(
            total: report.totalRuns, wins: report.totalWins, winratePct: report.overallWinrate * 100,
            best: bestBucket.map { (key: $0.key.lowercased(), winratePct: $0.winrate * 100, runs: $0.runs) },
            highest: report.highestAscension, averageAscension: average,
            recent: runs.prefix(recentPathRuns).reversed().map { (won: $0.won, abandoned: $0.wasAbandoned) },
            lastTen: (wins: lastTen.filter(\.won).count, count: lastTen.count)
        )
    }

    static func characterRows(_ runs: [Run], report: Report) -> [CharacterRow] {
        let extra = report.byCharacter.map(\.key).filter { !Names.roster.contains($0) }
        return (Names.roster + extra).map { key in
            let bucket = report.byCharacter.first { $0.key == key }
            let counted = runs.filter { $0.character == key && $0.countsForStreaks }
            let streak = counted.prefix(while: \.won).count
            return CharacterRow(
                key: key, runs: bucket?.runs ?? 0, wins: bucket?.wins ?? 0,
                winratePct: (bucket?.winrate ?? 0) * 100, streak: streak >= streakShownFrom ? streak : 0
            )
        }
    }

    static func trend(_ runs: [Run]) -> Trend? {
        let sorted = runs.reversed().map(\.won)
        let n = sorted.count
        guard n >= minChartRuns else { return nil }
        let window = min(10, max(3, n / 4))
        var values: [Double] = []
        for i in 0..<n {
            let slice = sorted[max(0, i - window + 1)...i]
            values.append(Double(slice.filter { $0 }.count) / Double(slice.count))
        }
        return Trend(values: values, window: window, lifetime: Double(sorted.filter { $0 }.count) / Double(n))
    }

    static func floors(_ runs: [Run]) -> [FloorBin]? {
        let ended = runs.filter { $0.floorReached > 0 }
        guard ended.count >= minChartRuns,
              let low = ended.map(\.floorReached).min(), let high = ended.map(\.floorReached).max()
        else { return nil }
        let size = max(1, Int((Double(high - low + 1) / Double(maxFloorBins)).rounded(.up)))
        let count = (high - low) / size + 1
        var wins = Array(repeating: 0, count: count), losses = Array(repeating: 0, count: count)
        for run in ended {
            let bin = (run.floorReached - low) / size
            if run.won { wins[bin] += 1 } else { losses[bin] += 1 }
        }
        return (0..<count).map { i in
            let start = low + i * size
            return FloorBin(label: size == 1 ? "\(start)" : "\(start)–\(start + size - 1)", wins: wins[i], losses: losses[i])
        }
    }
}
