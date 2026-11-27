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
        #expect(RunsLogic.actSummary([.combat, .combat, .elite, .boss, .unknown]) == "2 enemies · 1 elite · 1 boss")
    }
}
