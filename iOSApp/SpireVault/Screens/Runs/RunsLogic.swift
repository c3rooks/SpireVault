import Foundation

/// The Runs tab's filters, as the site keeps them (script.js applyRunFilters).
struct RunFilter: Equatable, Codable {
    var character = "all"
    var outcome = "all"          // all, wins, losses
    var tier = "all"             // all, a0, early, mid, expert, master
    var mode = "all"             // all, standard, blitz, dread
    var party = "all"            // all, solo, coop
    var search = ""

    static let key = "runs.filters"

    static func load() -> RunFilter {
        UserDefaults.standard.data(forKey: key).flatMap { try? JSONDecoder().decode(RunFilter.self, from: $0) } ?? RunFilter()
    }

    func save() { UserDefaults.standard.set(try? JSONEncoder().encode(self), forKey: Self.key) }

    static let tiers: [(id: String, label: String, band: ClosedRange<Int>?)] = [
        ("all", "All Asc", nil), ("a0", "A0", 0...0), ("early", "A1–A3", 1...3),
        ("mid", "A4–A6", 4...6), ("expert", "A7–A9", 7...9), ("master", "A10", 10...10),
    ]
}

/// A day range, inclusive (local days).
struct DayRange: Equatable {
    var from: Date
    var to: Date
    var preset: String?

    func contains(_ day: Date) -> Bool { day >= from && day <= to }

    static func preset(_ id: String, now: Date = Date()) -> DayRange? {
        let cal = Calendar.current
        let today = cal.startOfDay(for: now)
        switch id {
        case "today": return DayRange(from: today, to: today, preset: id)
        case "week": return DayRange(from: cal.date(byAdding: .day, value: -6, to: today) ?? today, to: today, preset: id)
        case "month": return DayRange(from: cal.date(from: cal.dateComponents([.year, .month], from: today)) ?? today, to: today, preset: id)
        default: return nil
        }
    }

    static let presetLabels = [("today", "Today"), ("week", "Last 7 days"), ("month", "This month")]

    /// "Today", "Last 7 days", "Nov 16", "Nov 10 – 16".
    var label: String {
        if let preset, let label = Self.presetLabels.first(where: { $0.0 == preset })?.1 { return label }
        let cal = Calendar.current
        if from == to, cal.isDateInToday(from) { return "Today" }
        let year = cal.component(.year, from: Date())
        let style = Date.FormatStyle().month(.abbreviated).day()
        let withYear = cal.component(.year, from: from) != year || cal.component(.year, from: to) != year
        let fmt = withYear ? style.year() : style
        if from == to { return from.formatted(fmt) }
        return "\(from.formatted(fmt)) – \(to.formatted(fmt))"
    }
}

enum RunsLogic {
    static let pageSize = 20

    /// A run's local day, clamped to today (a run dated ahead counts as today).
    static func day(_ run: Run) -> Date {
        let cal = Calendar.current
        let date = min(run.endedAt, Date())
        return cal.startOfDay(for: date)
    }

    static func isCustom(_ run: Run) -> Bool { run.isCustom || run.gameMode == "custom" }

    static func mode(_ run: Run) -> String { run.offLadderMode ?? "standard" }

    static func apply(_ runs: [Run], filter: RunFilter, range: DayRange?, ignoreDate: Bool = false) -> [Run] {
        let query = filter.search.trimmingCharacters(in: .whitespaces).lowercased()
        let anyCoop = runs.contains(where: \.isCoop)
        let band = RunFilter.tiers.first { $0.id == filter.tier }?.band
        let tiersApply = filter.mode != "blitz" && filter.mode != "dread"
        return runs.filter { run in
            if !ignoreDate, let range, !range.contains(day(run)) { return false }
            if filter.character != "all" && run.character != filter.character { return false }
            if filter.outcome == "wins" && !run.won { return false }
            if filter.outcome == "losses" && run.won { return false }
            if filter.mode != "all" && mode(run) != filter.mode { return false }
            if filter.party != "all" && (run.isCoop ? "coop" : "solo") != filter.party { return false }
            if tiersApply, let band {
                guard run.isLadder, band.contains(min(10, run.ascension)) else { return false }
            }
            if !query.isEmpty {
                var hay = [run.character, run.offLadderMode ?? "", run.seed ?? "", run.won ? "victory win" : "defeat loss"]
                if run.isCoop { hay.append("co-op coop multiplayer") } else if anyCoop { hay.append("solo") }
                if isCustom(run) { hay.append("custom") }
                if !hay.joined(separator: " ").lowercased().contains(query) { return false }
            }
            return true
        }
    }

    /// Today / Yesterday / This week / Last week / October 2026.
    static func group(_ run: Run, now: Date = Date()) -> String {
        let cal = Calendar.current
        let days = cal.dateComponents([.day], from: cal.startOfDay(for: run.endedAt), to: cal.startOfDay(for: now)).day ?? 0
        if days <= 0 { return "Today" }
        if days == 1 { return "Yesterday" }
        if days < 7 { return "This week" }
        if days < 14 { return "Last week" }
        return run.endedAt.formatted(.dateTime.month(.wide).year())
    }

    /// Per-day labels while a date is picked: Today, Yesterday, Saturday, Nov 15.
    static func dayGroup(_ run: Run) -> String {
        let cal = Calendar.current
        let day = day(run)
        if cal.isDateInToday(day) { return "Today" }
        if cal.isDateInYesterday(day) { return "Yesterday" }
        let sameYear = cal.component(.year, from: day) == cal.component(.year, from: Date())
        let style = Date.FormatStyle().weekday(.wide).month(.abbreviated).day()
        return day.formatted(sameYear ? style : style.year())
    }

    enum Result { case win, loss, abandon }

    static func result(_ run: Run) -> Result { run.won ? .win : run.wasAbandoned ? .abandon : .loss }

    static func stamp(_ result: Result) -> String {
        switch result {
        case .win: return "Victory"
        case .loss: return "Defeat"
        case .abandon: return "Abandoned"
        }
    }

    /// "Conquered the Spire in 42m", "Slain by Vantom on floor 30", "Fell on floor 12".
    static func fate(_ run: Run) -> String {
        let floor = run.floorReached > 0 ? " on floor \(run.floorReached)" : ""
        switch result(run) {
        case .win: return run.playTimeSeconds > 0 ? "Conquered the Spire in \(playTime(run.playTimeSeconds))" : "Conquered the Spire"
        case .abandon: return "Abandoned\(floor)"
        case .loss:
            if let killer = run.killedBy, !killer.isEmpty { return "Slain by \(Names.boss(killer))\(floor)" }
            return "Fell\(floor)"
        }
    }

    /// "42m", "1h 5m" (rounded minutes).
    static func playTime(_ seconds: Int) -> String {
        guard seconds > 0 else { return "—" }
        let minutes = Int((Double(seconds) / 60).rounded())
        return minutes < 60 ? "\(minutes)m" : "\(minutes / 60)h \(minutes % 60)m"
    }

    static let actNames = [1: "The Crawl", 2: "The Climb", 3: "The Final Push"]
    static let numerals = ["I", "II", "III", "IV", "V", "VI"]

    static func roomLabel(_ room: Room) -> (one: String, many: String) {
        switch room {
        case .combat: return ("Enemy", "enemies")
        case .elite: return ("Elite", "elites")
        case .shop: return ("Merchant", "merchants")
        case .rest: return ("Rest", "rests")
        case .event, .unknown: return ("Unknown", "unknowns")
        case .chest: return ("Treasure", "treasures")
        case .boss: return ("Boss", "bosses")
        }
    }

    static func roomIcon(_ room: Room) -> URL {
        let file: String
        switch room {
        case .combat: file = "combat"
        case .elite: file = "elite"
        case .shop: file = "shop"
        case .rest: file = "rest"
        case .event, .unknown: file = "event"
        case .chest: file = "chest"
        case .boss: file = "boss"
        }
        return AppConfig.assetOrigin.appendingPathComponent("assets/sts2/map-icons/\(file).webp")
    }

    /// "9 enemies · 2 elites · 1 boss" in the site's order.
    static func actSummary(_ rooms: [Room]) -> String {
        let order: [Room] = [.combat, .elite, .shop, .rest, .event, .chest, .boss]
        return order.compactMap { kind -> String? in
            let n = rooms.filter { $0 == kind }.count
            guard n > 0 else { return nil }
            let label = roomLabel(kind)
            return "\(n) \(n == 1 ? label.one.lowercased() : label.many)"
        }
        .joined(separator: " · ")
    }

    struct DeckGroup: Identifiable {
        let raw: String
        let count: Int
        var id: String { raw }
        var upgraded: Bool { raw.contains("+") }
        var base: String { String(raw.split(separator: "+").first ?? Substring(raw)) }
    }

    /// The deck grouped by exact id, basics (Strike, Defend) last.
    static func deck(_ cards: [String]) -> [DeckGroup] {
        var order: [String] = []
        var counts: [String: Int] = [:]
        for card in cards {
            if counts[card] == nil { order.append(card) }
            counts[card, default: 0] += 1
        }
        func isBasic(_ raw: String) -> Bool {
            let parts = (raw.split(separator: "+").first ?? "").lowercased().split(separator: "_").map(String.init).filter { !Names.classTokens.contains($0) }
            return parts.count == 1 && (parts[0] == "strike" || parts[0] == "defend")
        }
        let groups = order.map { DeckGroup(raw: $0, count: counts[$0] ?? 1) }
        return groups.filter { !isBasic($0.raw) } + groups.filter { isBasic($0.raw) }
    }

    static func link(_ run: Run) -> String { "https://app.spirevault.app/?tab=runs&run=\(run.id)" }
}
