import SwiftUI

/// What the site knows about a relic (bundled from Web/lib/relic-info.js).
struct RelicInfo: Decodable, Sendable {
    let rarity: String?
    let effect: String
    let tip: String
    let synergy: [String]

    static let all: [String: RelicInfo] = {
        guard let url = Bundle.main.url(forResource: "relic-info", withExtension: "json"),
              let data = try? Data(contentsOf: url),
              let decoded = try? JSONDecoder().decode([String: RelicInfo].self, from: data)
        else { return [:] }
        return decoded
    }()

    /// Info is keyed by the concatenated slug ("songbow"); run data says "song_bow".
    static func of(_ id: String) -> RelicInfo? {
        let raw = id.trimmingCharacters(in: .whitespaces).lowercased()
        return all[raw] ?? all[raw.replacingOccurrences(of: "_", with: "")]
    }

    static func rarityColor(_ rarity: String?) -> Color {
        switch rarity {
        case "starter": return Theme.text3
        case "uncommon": return Theme.info
        case "rare": return Theme.gold
        case "ancient", "boss": return Theme.violet
        case "shop": return Theme.win
        case "event": return Color(hex: 0xFF9A5C)
        default: return Theme.text2
        }
    }
}

/// Top Relics: the relics you win with most, weighted so a lucky run can't
/// top the list (views-relics.js).
struct RelicsScreen: View {
    @Environment(AppModel.self) private var app
    @State private var open: Report.RelicBucket?

    var body: some View {
        let report = Report(runs: app.runs.runs)
        let relics = report.byRelic
        let baseline = report.overallWinrate
        TabPage(title: "Top Relics", subtitle: "Best relics by win rate, weighted by runs.", pushed: true) {
            VStack(alignment: .leading, spacing: 22) {
                if relics.isEmpty {
                    EmptyPanel(symbol: "sparkles", title: "The shelf is still bare",
                               text: "Not enough data yet — pick a relic at least 3 times to see a win rate here.")
                } else {
                    SectionTitle(title: "Best relics", sub: "")
                    (Text("A relic you've had in only a few runs counts for less, so one lucky run can't top the list. It needs 3+ runs to show. ")
                     + Text("Tap any relic for details.").bold())
                        .font(Theme.text(15)).foregroundStyle(Theme.text2)
                    ToneLegend(baselinePct: baseline * 100, lowSampleLabel: "Under 10 runs")
                    Podium(items: relics, name: { Names.relic($0.id) }) { relic, first in
                        Button { open = relic } label: {
                            ArtImage(Names.relicArt(relic.id)).frame(width: first ? 74 : 62, height: first ? 74 : 62)
                                .frame(width: first ? 96 : 82, height: first ? 96 : 82)
                                .background(RoundedRectangle(cornerRadius: 14).fill(Theme.surface2))
                                .overlay(RoundedRectangle(cornerRadius: 14).strokeBorder(Theme.ink, lineWidth: Theme.outline))
                        }
                        .buttonStyle(PressableCard())
                    } stats: { relic in
                        let tone = Tone.of(winrate: relic.winrate, lowerBound: relic.wilson, baseline: baseline)
                        Button { open = relic } label: {
                            VStack(spacing: 4) {
                                if let rarity = RelicInfo.of(relic.id)?.rarity {
                                    Text(rarity.capitalized).font(Theme.text(11, .heavy)).foregroundStyle(Theme.onPaper2)
                                }
                                HStack(alignment: .firstTextBaseline, spacing: 1) {
                                    Text(Stats.fixed(relic.winrate * 100)).font(Theme.display(26))
                                    Text("%").font(Theme.heading(13))
                                }
                                .foregroundStyle(Theme.onPaper)
                                RankBar(value: relic.winrate, color: tone == .below ? Theme.onPaper2 : tone.color, hatched: relic.runs < 10)
                                Text(Stats.plural(relic.wins, "win")).font(Theme.text(12, .bold)).foregroundStyle(Theme.onPaper2)
                                Text(Stats.plural(relic.runs, "run")).font(Theme.text(12, .bold)).foregroundStyle(Theme.onPaper2)
                                if relic.runs < 10 { LowSampleStamp().padding(.top, 2) }
                            }
                        }
                        .buttonStyle(.plain)
                        .accessibilityLabel(speech(relic, rank: (relics.firstIndex { $0.id == relic.id } ?? 0) + 1, tone: tone))
                    }
                    if relics.count > 3 {
                        VStack(spacing: 0) {
                            ForEach(Array(relics.enumerated()).dropFirst(3), id: \.element.id) { index, relic in
                                Button { open = relic } label: { RelicRow(rank: index + 1, relic: relic, baseline: baseline) }
                                    .buttonStyle(.plain)
                                    .accessibilityLabel(speech(relic, rank: index + 1, tone: Tone.of(winrate: relic.winrate, lowerBound: relic.wilson, baseline: baseline)))
                                if index + 1 < relics.count { Divider().overlay(Theme.line) }
                            }
                        }
                        .padding(.horizontal, 14)
                        .inkPanel()
                    }
                }
            }
        }
        .sheet(item: $open) { relic in
            RelicSheet(relic: relic, baseline: baseline)
                .presentationDetents([.medium, .large])
                .presentationDragIndicator(.visible)
                .presentationBackground(Theme.paper)
        }
    }

    private func speech(_ relic: Report.RelicBucket, rank: Int, tone: Tone) -> String {
        "Rank \(rank), \(Names.relic(relic.id)): \(Stats.fixed(relic.winrate * 100)) percent win rate, \(Stats.plural(relic.wins, "win")) in \(Stats.plural(relic.runs, "run")). \(tone.label).\(relic.runs < 10 ? " Small sample, treat the win rate as a hint." : "") Show details."
    }
}

extension Report.RelicBucket: Identifiable {}

private struct RelicRow: View {
    let rank: Int
    let relic: Report.RelicBucket
    let baseline: Double

    var body: some View {
        let tone = Tone.of(winrate: relic.winrate, lowerBound: relic.wilson, baseline: baseline)
        let rarity = RelicInfo.of(relic.id)?.rarity
        HStack(spacing: 12) {
            Text("\(rank)").font(Theme.heading(17)).foregroundStyle(Theme.text2).frame(width: 24)
            ArtImage(Names.relicArt(relic.id)).frame(width: 34, height: 34)
                .frame(width: 46, height: 46).background(Circle().fill(Theme.ink))
            VStack(alignment: .leading, spacing: 5) {
                Text(Names.relic(relic.id)).font(Theme.text(15, .heavy)).foregroundStyle(Theme.text).lineLimit(1)
                FlowLayout(spacing: 6) {
                    if let rarity {
                        let color = RelicInfo.rarityColor(rarity)
                        Text(rarity.uppercased()).font(Theme.text(10, .heavy)).tracking(1).foregroundStyle(color)
                            .padding(.horizontal, 7).frame(height: 18).overlay(Capsule().strokeBorder(color, lineWidth: 1.2))
                    }
                    if relic.runs < 10 {
                        Text("LOW SAMPLE").font(Theme.text(10, .heavy)).tracking(1).foregroundStyle(Theme.text2)
                            .padding(.horizontal, 7).frame(height: 18)
                            .overlay(Capsule().strokeBorder(Theme.text2, style: StrokeStyle(lineWidth: 1, dash: [3, 2])))
                    }
                }
                HStack(spacing: 12) {
                    (Text("\(relic.wins)").bold() + Text(relic.wins == 1 ? " win" : " wins"))
                    (Text("\(relic.runs)").bold() + Text(relic.runs == 1 ? " run" : " runs"))
                }
                .font(Theme.text(13)).foregroundStyle(Theme.text2)
                RankBar(value: relic.winrate, color: tone.color, hatched: relic.runs < 10)
            }
            Text("\(Stats.fixed(relic.winrate * 100))%").font(Theme.display(22)).foregroundStyle(tone.color).frame(minWidth: 64, alignment: .trailing)
            Image(systemName: "chevron.right").font(.system(size: 12, weight: .heavy)).foregroundStyle(Theme.text3)
        }
        .padding(.vertical, 12)
        .contentShape(Rectangle())
    }
}

/// One relic on parchment: what it does, when to take it, and your record.
private struct RelicSheet: View {
    let relic: Report.RelicBucket
    let baseline: Double
    @Environment(\.dismiss) private var dismiss

    var body: some View {
        let info = RelicInfo.of(relic.id)
        let tone = Tone.of(winrate: relic.winrate, lowerBound: relic.wilson, baseline: baseline)
        ScrollView {
            VStack(alignment: .leading, spacing: 18) {
                HStack(spacing: 14) {
                    ArtImage(Names.relicArt(relic.id)).frame(width: 64, height: 64)
                        .frame(width: 84, height: 84).background(Circle().fill(Theme.paper2))
                        .overlay(Circle().strokeBorder(Theme.ink, lineWidth: Theme.outline))
                    VStack(alignment: .leading, spacing: 4) {
                        Text(info?.rarity.map { "\($0.capitalized) relic" } ?? "Relic").font(Theme.text(13, .heavy)).foregroundStyle(Theme.onPaper2)
                        Text(Names.relic(relic.id)).font(Theme.display(30)).foregroundStyle(Theme.onPaper)
                    }
                    Spacer()
                    Button { dismiss() } label: {
                        Image(systemName: "xmark").font(.system(size: 15, weight: .heavy)).foregroundStyle(Theme.onPaper).frame(width: 42, height: 42)
                    }
                    .buttonStyle(InkSquareStyle(fill: Theme.paper))
                    .accessibilityLabel("Close detail")
                }
                if let info {
                    lore("In-game effect", info.effect)
                    lore("When to pick", info.tip)
                    if !info.synergy.isEmpty {
                        VStack(alignment: .leading, spacing: 8) {
                            Text("PAIRS WITH").font(Theme.text(12, .heavy)).tracking(1.4).foregroundStyle(Theme.onPaper2)
                            FlowLayout(spacing: 6) {
                                ForEach(info.synergy, id: \.self) { item in
                                    Text(item).font(Theme.text(13, .bold)).foregroundStyle(Theme.onPaper)
                                        .padding(.horizontal, 10).frame(height: 28)
                                        .background(Capsule().fill(Theme.paper2))
                                        .overlay(Capsule().strokeBorder(Theme.ink, lineWidth: 1.5))
                                }
                            }
                        }
                    }
                } else {
                    Text("In-game effect copy not yet on file. Personal stats below.").font(Theme.text(14)).foregroundStyle(Theme.onPaper2)
                }
                VStack(alignment: .leading, spacing: 10) {
                    Text("Your record with this relic").font(Theme.heading(18)).foregroundStyle(Theme.onPaper)
                    HStack(alignment: .firstTextBaseline, spacing: 6) {
                        Text("\(Stats.fixed(relic.winrate * 100))%").font(Theme.display(40)).foregroundStyle(Theme.onPaper)
                        Text("win rate").font(Theme.text(14, .bold)).foregroundStyle(Theme.onPaper2)
                    }
                    RankBar(value: relic.winrate, color: tone == .below ? Theme.onPaper2 : tone.color, hatched: relic.runs < 10, height: 10)
                    HStack(spacing: 6) {
                        Circle().fill(tone == .below ? Theme.onPaper2 : tone.color).frame(width: 8, height: 8)
                        Text(tone.label + (relic.runs < 10 ? " · under 10 runs, so treat it as a hint" : "")).font(Theme.text(13, .semibold)).foregroundStyle(Theme.onPaper2)
                    }
                    HStack(spacing: 0) {
                        cell("Picked", Stats.plural(relic.runs, "run"))
                        cell("Wins", "\(relic.wins)")
                        cell("Losses", "\(relic.runs - relic.wins)")
                    }
                }
                .padding(16)
                .background(RoundedRectangle(cornerRadius: Theme.radius, style: .continuous).fill(Theme.paper2))
                .overlay(RoundedRectangle(cornerRadius: Theme.radius, style: .continuous).strokeBorder(Theme.ink, lineWidth: Theme.outline))
            }
            .padding(20)
        }
    }

    private func lore(_ title: String, _ text: String) -> some View {
        VStack(alignment: .leading, spacing: 6) {
            Text(title.uppercased()).font(Theme.text(12, .heavy)).tracking(1.4).foregroundStyle(Theme.onPaper2)
            Text(text).font(Theme.text(15)).foregroundStyle(Theme.onPaper)
        }
    }

    private func cell(_ label: String, _ value: String) -> some View {
        VStack(alignment: .leading, spacing: 2) {
            Text(value).font(Theme.display(20)).foregroundStyle(Theme.onPaper)
            Text(label.uppercased()).font(Theme.text(11, .heavy)).tracking(1.2).foregroundStyle(Theme.onPaper2)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }
}
