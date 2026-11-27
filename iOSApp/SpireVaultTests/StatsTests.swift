import Foundation
import Testing
@testable import SpireVault

/// A climb for tests; `daysAgo` sets when it ended.
private func climb(
    _ id: String, _ character: String = "ironclad", won: Bool, asc: Int = 5, floor: Int = 30,
    daysAgo: Double = 1, mode: String? = "standard", custom: Bool = false, seconds: Int = 1800, relics: [String] = []
) -> Run {
    Run(
        id: id, character: character, ascension: asc, floorReached: floor, won: won, playTimeSeconds: seconds,
        endedAt: Date(timeIntervalSinceNow: -daysAgo * 86_400), startedAt: nil, seed: nil, killedBy: nil,
        relics: relics, deckAtEnd: [], gameMode: mode, wasAbandoned: false, isCustom: custom, modifiers: [],
        path: [], partySize: 1, party: [], cardPicks: []
    )
}

@Suite("Reading the account copy")
struct WireTests {
    @Test("A run reads with its picks, rooms and dates; a broken record is skipped")
    func decodes() throws {
        let json = """
        {"runs":[
          {"id":"sts2-1","character":"silent","ascension":7,"floorReached":49,"won":true,"playTimeSeconds":2100,
           "endedAt":"2026-11-24T17:40:53.000Z","relics":["ring_of_the_snake"],"deckAtEnd":["strike_silent"],
           "picks":"3:backflip|neutralize,dagger_throw;7:|footwork","path":["cevb","rs"],"gameMode":"Daily","partySize":2,"party":["silent","defect"]},
          {"character":"no id here"},
          "not even an object"
        ]}
        """
        let copy = try JSONDecoder().decode(RunCopy.self, from: Data(json.utf8))
        #expect(copy.runs.count == 1)
        let run = try #require(copy.runs.first)
        #expect(run.character == "silent" && run.won && run.ascension == 7)
        #expect(run.gameMode == "daily" && !run.countsForStreaks)
        #expect(run.isCoop)
        #expect(run.path == [[.combat, .elite, .event, .boss], [.rest, .shop]])
        #expect(run.cardPicks == [
            CardPick(floor: 3, picked: "backflip", skipped: ["neutralize", "dagger_throw"]),
            CardPick(floor: 7, picked: nil, skipped: ["footwork"]),
        ])
        #expect(run.endedAt == WireDate.parse("2026-11-24T17:40:53Z"))
    }
}

@Suite("Totals and rankings")
struct ReportTests {
    @Test("Characters rank by climbs then wins; relics need 3 climbs and rank by Wilson")
    func buckets() {
        let runs = [
            climb("a", "silent", won: true, relics: ["sai"]), climb("b", "silent", won: false, relics: ["sai"]),
            climb("c", "ironclad", won: true, relics: ["sai", "anchor"]), climb("d", "ironclad", won: true, relics: ["anchor"]),
            climb("e", "defect", won: false, relics: ["anchor"]),
        ]
        let report = Report(runs: runs)
        #expect(report.totalRuns == 5 && report.totalWins == 3)
        #expect(report.byCharacter.map(\.key) == ["ironclad", "silent", "defect"])
        #expect(report.byRelic.map(\.id) == ["sai", "anchor"] || report.byRelic.map(\.id) == ["anchor", "sai"])
        #expect(report.byRelic.allSatisfy { $0.runs >= 3 })
    }

    @Test("Blitz and Dread stay off the ascension ladder")
    func ladder() {
        let report = Report(runs: [climb("a", won: true, asc: 9, mode: "blitz"), climb("b", won: false, asc: 4)])
        #expect(report.highestAscension?.level == 4)
    }

    @Test("Wilson lower bound matches the site's formula")
    func wilson() {
        #expect(abs(Stats.wilsonLowerBound(wins: 8, runs: 9) - 0.5650) < 0.001)
        #expect(Stats.wilsonLowerBound(wins: 0, runs: 0) == 0)
    }
}

@Suite("Your hand")
struct HandTests {
    @Test("Ten climbs or fewer ask for more before showing a trend")
    func recentFormShort() {
        let runs = (0..<4).map { climb("r\($0)", won: $0 == 0, daysAgo: Double($0)) }
        let card = HandModel.recentForm(runs)
        #expect(card.value == "25")
        #expect(card.rules == "1W–3L · need 11+ runs for a trend")
    }

    @Test("Recent form compares with lifetime")
    func recentFormTrend() {
        // Newest 10: 3 wins (30%). All 20: 3 wins (15%).
        let runs = (0..<20).map { climb("r\($0)", won: $0 < 3, daysAgo: Double($0)) }
        let card = HandModel.recentForm(runs)
        #expect(card.value == "30")
        #expect(card.rules == "3W–7L · **+15** vs. lifetime")
        #expect(card.tone == .win && card.trend == .up)
    }

    @Test("Custom and daily climbs never break or extend a streak")
    func streaks() {
        let runs = [
            climb("1", won: false, daysAgo: 0, mode: "daily"),
            climb("2", won: true, daysAgo: 1),
            climb("3", won: false, daysAgo: 2, custom: true),
            climb("4", won: true, daysAgo: 3),
            climb("5", won: false, daysAgo: 4),
        ]
        let streak = HandModel.currentStreak(runs)
        #expect(streak.won == true && streak.count == 2)
        let cards = HandModel.streakCards(runs)
        #expect(cards[0].title == "Win streak" && cards[0].rules == "2 in a row — a new personal best")
        #expect(cards[1].value == "2" && cards[1].unit == "wins")
        #expect(cards[1].rules == "Set on **Ironclad** at A5")
    }

    @Test("Records: best floor prefers a win, fastest win prints minutes and seconds")
    func records() {
        let runs = [climb("a", won: false, floor: 48, daysAgo: 2), climb("b", won: true, floor: 48, daysAgo: 3, seconds: 4503)]
        let cards = HandModel.recordCards(runs, now: Date())
        #expect(cards[0].rules == "**Ironclad** at A5 · Victory")
        #expect(cards[1].value == "75:03")
        #expect(cards[2].value == "2" && cards[2].rules == "Back at it after a quiet stretch")
    }
}

@Suite("Charts")
struct ChartTests {
    @Test("The trend needs 5 climbs and uses a window of n/4 between 3 and 10")
    func trend() {
        #expect(OverviewModel.trend((0..<4).map { climb("\($0)", won: true) }) == nil)
        let trend = OverviewModel.trend((0..<40).map { climb("\($0)", won: $0 % 2 == 0, daysAgo: Double($0)) })
        #expect(trend?.window == 10)
        #expect(trend?.values.count == 40)
        #expect(trend?.lifetime == 0.5)
    }

    @Test("Floors fall into contiguous bins with en-dash labels")
    func floors() {
        let runs = [1, 2, 30, 61, 62].enumerated().map { climb("\($0.offset)", won: $0.offset == 4, floor: $0.element) }
        let bins = OverviewModel.floors(runs) ?? []
        #expect(bins.first?.label == "1–3")
        #expect(bins.reduce(0) { $0 + $1.wins + $1.losses } == 5)
        #expect(bins.last?.wins == 1)
    }
}

@Suite("Steam sign-in answer")
struct SignInAnswerTests {
    @Test("Only this attempt's answer, from the app's own address, is taken")
    @MainActor
    func answer() throws {
        let good = URL(string: "thevault://auth?steamid=76561198000000001&persona=c3rooks&session=abcdEFGH1234_-xyz&nonce=n1&avatar=https://avatars.steamstatic.com/a.jpg")!
        let session = try SteamSignIn.session(from: good, nonce: "n1")
        #expect(session.persona == "c3rooks" && session.avatar != nil)
        #expect(throws: SteamSignIn.Failure.refused) { try SteamSignIn.session(from: good, nonce: "other") }
        let elsewhere = URL(string: "https://evil.example/auth?steamid=76561198000000001&session=abcdEFGH1234_-xyz&nonce=n1")!
        #expect(throws: SteamSignIn.Failure.refused) { try SteamSignIn.session(from: elsewhere, nonce: "n1") }
    }
}
