import Foundation
import Testing
@testable import SpireVault

private func climb(_ id: String, _ character: String = "silent", won: Bool = false, asc: Int = 3, mode: String? = "standard",
                   party: Int = 1, picks: [CardPick] = [], daysAgo: Double = 1) -> Run {
    Run(id: id, character: character, ascension: asc, floorReached: 30, won: won, playTimeSeconds: 900,
        endedAt: Date(timeIntervalSinceNow: -daysAgo * 86_400), startedAt: nil, seed: nil, killedBy: nil,
        relics: [], deckAtEnd: [], gameMode: mode, wasAbandoned: false, isCustom: false, modifiers: [],
        path: [], partySize: party, party: [], cardPicks: picks)
}

@Suite("More pages")
struct MoreTests {
    @Test("Card picks: 3+ picks to list, ranked by picks; skipped means picked under half the time")
    func cards() {
        let a = CardPick(floor: 1, picked: "silent_backflip", skipped: ["silent_neutralize", "silent_footwork"])
        let b = CardPick(floor: 2, picked: nil, skipped: ["silent_neutralize", "silent_footwork"])
        let runs = [
            climb("1", won: true, picks: [a, b]), climb("2", won: false, picks: [a, b]),
            climb("3", won: true, picks: [a]), climb("4", picks: [b]),
        ]
        let stats = CardStats(runs: runs)
        #expect(stats.picked.map(\.key) == ["silent_backflip"])
        #expect(stats.picked.first?.picks == 3 && stats.picked.first?.wins == 2)
        #expect(stats.picked.first?.pickRate == 1)
        #expect(Set(stats.skipped.map(\.key)) == ["silent_neutralize", "silent_footwork"])
        #expect(stats.skipped.allSatisfy { $0.pickRate == 0 && $0.offered == 6 })
        #expect(CardStats.classKey("strike_silent") == "silent")
    }

    @Test("Tone: proven when even the low estimate beats your average")
    func tone() {
        #expect(Tone.of(winrate: 0.9, lowerBound: 0.6, baseline: 0.5) == .proven)
        #expect(Tone.of(winrate: 0.7, lowerBound: 0.3, baseline: 0.5) == .above)
        #expect(Tone.of(winrate: 0.4, lowerBound: 0.1, baseline: 0.5) == .below)
    }

    @Test("Ascensions: A0–A10 rows, the peak, Blitz kept apart, climbers per level")
    func ascensions() {
        let runs = [
            climb("1", won: true, asc: 4), climb("2", asc: 4), climb("3", "ironclad", asc: 7),
            climb("4", asc: 9, mode: "blitz"), climb("5", "ironclad", won: true, asc: 4),
        ]
        let model = AscensionModel(runs: runs, filter: SpireFilter())
        #expect(model.levels.count == 11)
        #expect(model.peak == 7)
        #expect(model.levels[4].runs == 3 && model.levels[4].wins == 2)
        let climbers = model.climbers(at: 4)
        #expect(climbers.rows.map(\.key) == ["ironclad", "silent"])
        let blitz = AscensionModel(runs: runs, filter: SpireFilter(character: "all", ladder: "blitz", party: "all"))
        #expect(blitz.levels.count == 10 && blitz.peak == 9)
        #expect(AscensionInfo.shared.level(10)?.title == "Twin bosses")
        #expect(AscensionInfo.shared.tier(for: 5)?.label == "Mid climb")
    }

    @Test("A filter falls back when the history can't show it")
    func sanitize() {
        let runs = [climb("1", asc: 2)]
        let filter = SpireFilter(character: "defect", ladder: "blitz", party: "coop").sanitized(runs)
        #expect(filter == SpireFilter())
    }

    @Test("News ships with every post, newest first")
    func news() {
        #expect(NewsFeed.bundled.count >= 12)
        #expect(NewsFeed.latestStamp == NewsFeed.bundled.first?.id)
        #expect(NewsFeed.bundled.allSatisfy { !$0.title.isEmpty && !$0.blocks.isEmpty })
    }

    @Test("Relative times read like the site's")
    func ago() {
        #expect(HighlightsAPI.ago(Date(timeIntervalSinceNow: -30)) == "just now")
        #expect(HighlightsAPI.ago(Date(timeIntervalSinceNow: -600)) == "10 min ago")
        #expect(HighlightsAPI.ago(Date(timeIntervalSinceNow: -4000)) == "1h ago")
        #expect(HighlightsAPI.ago(Date(timeIntervalSinceNow: -3 * 86_400)) == "3d ago")
    }

    @Test("Relic notes match underscore ids from run data")
    func relicInfo() {
        #expect(RelicInfo.of("burning_blood") != nil)
        #expect(RelicInfo.of("burningblood") != nil)
    }
}

@Suite("Looking around")
struct SampleTests {
    @Test("The sample climbs load, newest about two hours ago")
    func sample() throws {
        let runs = RunCache.sample()
        #expect(runs.count == 73)
        let newest = try #require(runs.first)
        #expect(abs(Date().timeIntervalSince(newest.endedAt) - 7200) < 60)
        #expect(runs.contains { !$0.cardPicks.isEmpty })
    }
}
