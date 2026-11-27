import Foundation

/// The six cards of "Your hand", in the site's order and words
/// (script.js nextRecentFormCard, nextStreakCards, nextRecordCards).
struct HandCard: Identifiable, Sendable {
    enum Tone: Sendable { case win, loss, accent, gold, violet, info }
    enum Trend: Sendable { case up, down }

    let id: String
    let title: String
    let symbol: String
    let value: String
    let unit: String?
    let tone: Tone
    /// Rules text; `**…**` marks the bold part, as `<strong>` does on the site.
    let rules: String
    let trend: Trend?
    /// Cumulative win rate across the last climbs, oldest first (0…1).
    let spark: [Double]
    let hint: String?
}

enum HandModel {
    static let recentFormRuns = 10
    static let streakRule = "Custom and daily runs are not counted, as in the game's own stats"

    /// `runs` newest first.
    static func cards(_ runs: [Run], now: Date = Date()) -> [HandCard] {
        [recentForm(runs)] + streakCards(runs) + recordCards(runs, now: now)
    }

    static func recentForm(_ runs: [Run]) -> HandCard {
        let last = Array(runs.prefix(recentFormRuns))
        let wins = last.filter(\.won).count
        let losses = last.count - wins
        let pct = last.isEmpty ? 0 : Stats.jsRound(Double(wins) / Double(last.count) * 100)
        let lifetime = runs.isEmpty ? 0 : Stats.jsRound(Double(runs.filter(\.won).count) / Double(runs.count) * 100)
        let trend = pct - lifetime
        let record = "\(wins)W–\(losses)L"
        let rules: String
        if runs.count <= recentFormRuns { rules = "\(record) · need 11+ runs for a trend" }
        else if trend > 0 { rules = "\(record) · **+\(trend)** vs. lifetime" }
        else if trend < 0 { rules = "\(record) · **−\(-trend)** vs. lifetime" }
        else { rules = "\(record) · on par with lifetime" }
        let tone: HandCard.Tone = pct >= lifetime + 1 ? .win : (pct + 5 < lifetime ? .loss : .accent)
        var spark: [Double] = []
        var running = 0
        for (index, run) in last.reversed().enumerated() {
            if run.won { running += 1 }
            spark.append(Double(running) / Double(index + 1))
        }
        return HandCard(
            id: "form", title: "Recent form", symbol: "bolt.fill", value: String(pct), unit: "%", tone: tone, rules: rules,
            trend: runs.count > recentFormRuns ? (trend > 0 ? .up : trend < 0 ? .down : nil) : nil,
            spark: spark.count >= 2 ? spark : [], hint: nil
        )
    }

    // MARK: Streaks

    struct Streak: Sendable { let won: Bool?; let count: Int }
    struct BestStreak: Sendable { let count: Int; let run: Run? }

    /// The current run of same outcomes, newest first, custom and daily left out.
    static func currentStreak(_ runs: [Run]) -> Streak {
        let counted = runs.filter(\.countsForStreaks)
        guard let first = counted.first else { return Streak(won: nil, count: 0) }
        let count = counted.prefix { $0.won == first.won }.count
        return Streak(won: first.won, count: count)
    }

    /// The longest win streak ever, and the climb that completed it (first one reached wins ties).
    static func longestWinStreak(_ runs: [Run]) -> BestStreak {
        var best = 0, current = 0
        var bestRun: Run?
        for run in runs.filter(\.countsForStreaks).reversed() {
            current = run.won ? current + 1 : 0
            if current > best {
                best = current
                bestRun = run
            }
        }
        return BestStreak(count: best, run: bestRun)
    }

    static func streakCards(_ runs: [Run]) -> [HandCard] {
        let streak = currentStreak(runs)
        let longest = longestWinStreak(runs)
        let n = streak.count
        let active: HandCard
        switch streak.won {
        case true?:
            let rules = n == 1 ? "One win — keep the momentum"
                : longest.count > n ? "\(n) in a row · best is **\(longest.count)**"
                : "\(n) in a row — a new personal best"
            active = HandCard(id: "streak", title: "Win streak", symbol: "flame.fill", value: String(n), unit: nil, tone: .win, rules: rules, trend: nil, spark: [], hint: streakRule)
        case false?:
            let rules = n == 1 ? "One loss — reset and re\u{2011}roll" : "\(n) in a row — reset and re\u{2011}roll"
            active = HandCard(id: "streak", title: "Loss streak", symbol: "flame.fill", value: String(n), unit: nil, tone: .loss, rules: rules, trend: nil, spark: [], hint: streakRule)
        case nil:
            active = HandCard(id: "streak", title: "Active streak", symbol: "flame.fill", value: "0", unit: nil, tone: .accent, rules: "No active streak yet — play a run", trend: nil, spark: [], hint: streakRule)
        }
        let bestRules: String
        if longest.count > 0, let run = longest.run, !run.character.isEmpty {
            bestRules = "Set on **\(Names.character(run.character))**\(Stats.ascAtPhrase(run))"
        } else if longest.count > 0 {
            bestRules = "Set across your run history"
        } else {
            bestRules = "Win two in a row to start one"
        }
        let best = HandCard(id: "best", title: "Best streak", symbol: "crown.fill", value: String(longest.count), unit: longest.count == 1 ? "win" : "wins", tone: .gold, rules: bestRules, trend: nil, spark: [], hint: streakRule)
        return [active, best]
    }

    // MARK: Records

    static func recordCards(_ runs: [Run], now: Date) -> [HandCard] {
        let floorRun = runs.filter { $0.floorReached > 0 }.reduce(Run?.none) { best, run in
            guard let best else { return run }
            if run.floorReached != best.floorReached { return run.floorReached > best.floorReached ? run : best }
            if run.won != best.won { return run.won ? run : best }
            return run.ascension > best.ascension ? run : best
        }
        let floor = HandCard(
            id: "floor", title: "Best floor", symbol: "stairs", value: floorRun.map { String($0.floorReached) } ?? "—", unit: nil, tone: .violet,
            rules: floorRun.map { "**\(Names.character($0.character))**\(Stats.ascAtPhrase($0))\($0.won ? " · Victory" : "")" } ?? "Play one run to set this",
            trend: nil, spark: [], hint: nil
        )
        let fastest = runs.filter { $0.won && $0.playTimeSeconds > 0 }.min { $0.playTimeSeconds < $1.playTimeSeconds }
        let fast = HandCard(
            id: "fastest", title: "Fastest win", symbol: "clock.fill", value: fastest.map { Stats.playTimeStrict($0.playTimeSeconds) } ?? "—", unit: nil, tone: .info,
            rules: fastest.map { "**\(Names.character($0.character))**\(Stats.ascAtPhrase($0))" } ?? "No victories yet",
            trend: nil, spark: [], hint: nil
        )
        let week = weeklyCadence(runs, now: now)
        let delta = week.this - week.previous
        let weekRules = week.previous == 0 && week.this > 0 ? "Back at it after a quiet stretch"
            : delta > 0 ? "**+\(delta)** vs. last week"
            : delta < 0 ? "**−\(-delta)** vs. last week"
            : "Same pace as last week"
        let thisWeek = HandCard(
            id: "week", title: "This week", symbol: "calendar", value: String(week.this), unit: week.this == 1 ? "run" : "runs",
            tone: delta > 0 ? .win : delta < 0 ? .loss : .accent, rules: weekRules, trend: nil, spark: [], hint: nil
        )
        return [floor, fast, thisWeek]
    }

    static let week: TimeInterval = 7 * 24 * 3600

    /// Climbs in the last 7 days and the 7 before (script.js weeklyCadence).
    static func weeklyCadence(_ runs: [Run], now: Date) -> (this: Int, previous: Int) {
        var this = 0, previous = 0
        for run in runs {
            let age = max(0, now.timeIntervalSince(run.endedAt))
            if age < week { this += 1 } else if age < 2 * week { previous += 1 }
        }
        return (this, previous)
    }
}
