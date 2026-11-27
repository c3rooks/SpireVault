import SwiftUI

/// The Cards tab: the cards you pick most and how those runs end, then the
/// cards you pass over (views-cards.js cardsTabHtml).
struct CardsScreen: View {
    @Environment(AppModel.self) private var app

    var body: some View {
        let runs = app.runs.runs
        let stats = CardStats(runs: runs)
        let baseline = Report(runs: runs).overallWinrate
        TabPage(title: "Cards", subtitle: "The cards you pick, and how those runs end.", pushed: true) {
            VStack(alignment: .leading, spacing: 22) {
                SectionTitle(title: "Most-picked cards", sub: "")
                if stats.picked.isEmpty {
                    EmptyPanel(symbol: "rectangle.portrait.fill", title: nil,
                               text: stats.anyPicks || runs.isEmpty
                                ? "No card-pick data in your history yet."
                                : "Card picks for these runs haven't synced yet. Open SpireVault once on the computer where you read your saves and they'll appear here.")
                } else {
                    Text("How often you take each card when it's offered, and how many of those picks went on to win.")
                        .font(Theme.text(15)).foregroundStyle(Theme.text2)
                    ToneLegend(baselinePct: baseline * 100, lowSampleLabel: "Under 10 picks")
                    Podium(items: stats.picked, name: { Names.card($0.key) }) { card, first in
                        CardFace(card: card.key, width: first ? 104 : 90)
                    } stats: { card in
                        let tone = Tone.of(winrate: card.winrate, lowerBound: card.lowerBound, baseline: baseline)
                        VStack(spacing: 4) {
                            HStack(alignment: .firstTextBaseline, spacing: 1) {
                                Text(Stats.fixed(card.winrate * 100)).font(Theme.display(26))
                                Text("%").font(Theme.heading(13))
                            }
                            .foregroundStyle(Theme.onPaper)
                            Text("WIN RATE").font(Theme.text(10, .heavy)).tracking(1).foregroundStyle(Theme.onPaper2)
                            Text("\(Stats.jsRound(card.pickRate * 100))% PICK RATE").font(Theme.text(10, .heavy)).foregroundStyle(Theme.onPaper2)
                            Text("\(card.picks)× PICKED").font(Theme.text(10, .heavy)).foregroundStyle(Theme.onPaper2)
                            RankBar(value: card.winrate, color: tone == .below ? Theme.onPaper2 : tone.color, hatched: card.lowSample)
                            if card.lowSample { LowSampleStamp().padding(.top, 2) }
                        }
                        .accessibilityElement(children: .ignore)
                        .accessibilityLabel(speech(card))
                    }
                    if stats.picked.count > 3 {
                        VStack(spacing: 0) {
                            ForEach(Array(stats.picked.enumerated()).dropFirst(3), id: \.element.id) { rank, card in
                                PickedRow(rank: rank + 1, card: card, baseline: baseline)
                                    .accessibilityElement(children: .ignore)
                                    .accessibilityLabel(speech(card, rank: rank + 1))
                                if rank + 1 < stats.picked.count { Divider().overlay(Theme.line) }
                            }
                        }
                        .padding(.horizontal, 14)
                        .inkPanel()
                    }
                }
                if !stats.skipped.isEmpty {
                    SectionTitle(title: "Most-skipped cards", sub: "Offered often, picked rarely.").padding(.top, 10)
                    VStack(spacing: 0) {
                        ForEach(Array(stats.skipped.enumerated()), id: \.element.id) { index, card in
                            SkippedRow(rank: index + 1, card: card)
                            if index + 1 < stats.skipped.count { Divider().overlay(Theme.line) }
                        }
                    }
                    .padding(.horizontal, 14)
                    .inkPanel()
                }
            }
        }
    }

    private func speech(_ card: CardStats.Picked, rank: Int? = nil) -> String {
        let lead = rank.map { "Rank \($0), " } ?? ""
        return "\(lead)\(Names.card(card.key)): picked \(card.picks) times. Picked \(Stats.jsRound(card.pickRate * 100)) percent of the times offered. \(Stats.fixed(card.winrate * 100)) percent win rate, \(Stats.plural(card.wins, "win")).\(card.lowSample ? " Small sample." : "")"
    }
}

/// A card face from the game's art, tilted a hair like a card in hand.
struct CardFace: View {
    let card: String
    let width: CGFloat

    var body: some View {
        let art = Names.cardArt(card)
        ArtImage(art)
            .aspectRatio(205.0 / 256.0, contentMode: .fit)
            .frame(width: width)
            .background(RoundedRectangle(cornerRadius: 8).fill(Theme.surface2))
            .overlay {
                // No art on file: the card's name on a plain face, as the site does.
                if art.isEmpty {
                    Text(Names.card(card) + (card.contains("+") ? "+" : ""))
                        .font(Theme.text(width > 60 ? 13 : 9, .heavy)).foregroundStyle(Theme.text)
                        .multilineTextAlignment(.center).padding(4).minimumScaleFactor(0.6)
                }
            }
            .shadow(color: Theme.ink.opacity(0.8), radius: 0, x: 3, y: 3)
            .accessibilityHidden(true)
    }
}

private struct PickedRow: View {
    let rank: Int
    let card: CardStats.Picked
    let baseline: Double

    var body: some View {
        let tone = Tone.of(winrate: card.winrate, lowerBound: card.lowerBound, baseline: baseline)
        HStack(alignment: .center, spacing: 12) {
            Text("\(rank)").font(Theme.heading(17)).foregroundStyle(Theme.text2).frame(width: 24)
            CardFace(card: card.key, width: 44)
            VStack(alignment: .leading, spacing: 6) {
                HStack(spacing: 8) {
                    Text(Names.card(card.key)).font(Theme.text(15, .heavy)).foregroundStyle(Theme.text).lineLimit(1)
                    if let cls = CardStats.classKey(card.key) { ClassChip(key: cls) }
                }
                if card.lowSample {
                    Text("LOW SAMPLE").font(Theme.text(10, .heavy)).tracking(1).foregroundStyle(Theme.text2)
                        .padding(.horizontal, 6).frame(height: 18)
                        .overlay(Capsule().strokeBorder(Theme.text2, style: StrokeStyle(lineWidth: 1, dash: [3, 2])))
                }
                statLine("Picked", value: "\(card.picks)×", bar: nil, color: Theme.text)
                statLine("Pick rate", value: "\(Stats.jsRound(card.pickRate * 100))%", bar: card.pickRate, color: Theme.violet)
                statLine("Win rate", value: "\(Stats.fixed(card.winrate * 100))%", bar: card.winrate, color: tone.color, hatched: card.lowSample)
            }
        }
        .padding(.vertical, 12)
    }

    private func statLine(_ label: String, value: String, bar: Double?, color: Color, hatched: Bool = false) -> some View {
        HStack(spacing: 10) {
            Text(label).font(Theme.text(13, .medium)).foregroundStyle(Theme.text2).frame(width: 64, alignment: .leading)
            if let bar { RankBar(value: bar, color: color, hatched: hatched) }
            Spacer(minLength: 0)
            Text(value).font(Theme.text(14, .heavy)).foregroundStyle(bar == nil ? Theme.text : color).frame(minWidth: 48, alignment: .trailing)
        }
    }
}

private struct SkippedRow: View {
    let rank: Int
    let card: CardStats.Skipped

    var body: some View {
        HStack(spacing: 12) {
            Text("\(rank)").font(Theme.heading(17)).foregroundStyle(Theme.text2).frame(width: 24)
            CardFace(card: card.key, width: 44)
                .overlay(alignment: .topTrailing) {
                    Image(systemName: "xmark").font(.system(size: 9, weight: .black)).foregroundStyle(Theme.paper)
                        .frame(width: 18, height: 18).background(Circle().fill(Theme.loss)).offset(x: 5, y: -5)
                }
            VStack(alignment: .leading, spacing: 6) {
                HStack(spacing: 8) {
                    Text(Names.card(card.key)).font(Theme.text(15, .heavy)).foregroundStyle(Theme.text).lineLimit(1)
                    if let cls = CardStats.classKey(card.key) { ClassChip(key: cls) }
                }
                HStack(spacing: 14) {
                    (Text("Offered ").foregroundStyle(Theme.text2) + Text("\(card.offered)").foregroundStyle(Theme.text).bold())
                    (Text("Picked ").foregroundStyle(Theme.text2) + Text("\(card.picks)").foregroundStyle(Theme.text).bold())
                }
                .font(Theme.text(13))
                HStack(spacing: 10) {
                    Text("Pick rate").font(Theme.text(13, .medium)).foregroundStyle(Theme.text2).frame(width: 64, alignment: .leading)
                    RankBar(value: card.pickRate, color: Theme.violet)
                    Text("\(Stats.fixed(card.pickRate * 100))%").font(Theme.text(14, .heavy)).foregroundStyle(Theme.text).frame(minWidth: 48, alignment: .trailing)
                }
            }
        }
        .padding(.vertical, 12)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("Rank \(rank), \(Names.card(card.key)): offered \(card.offered) times, picked \(card.picks). Picked \(Stats.fixed(card.pickRate * 100)) percent of the time.")
    }
}

/// A quiet panel for "nothing here yet".
struct EmptyPanel: View {
    let symbol: String
    let title: String?
    let text: String

    var body: some View {
        VStack(spacing: 12) {
            Image(systemName: symbol).font(.system(size: 22, weight: .bold)).foregroundStyle(Theme.ink)
                .frame(width: 52, height: 52).background(Circle().fill(Theme.gold))
                .overlay(Circle().strokeBorder(Theme.ink, lineWidth: Theme.outline))
            if let title { Text(title).font(Theme.heading(22)).inkTitle(shadow: 2) }
            Text(text).font(Theme.text(15)).foregroundStyle(Theme.text2).multilineTextAlignment(.center)
        }
        .padding(24)
        .frame(maxWidth: .infinity)
        .inkPanel()
    }
}
