import SwiftUI

/// Small caps over a panel's parts ("RUN HISTORY", "BY CHARACTER").
struct Eyebrow: View {
    let text: String
    var body: some View {
        Text(text.uppercased())
            .font(Theme.text(12, .heavy))
            .tracking(1.6)
            .foregroundStyle(Theme.text2)
    }
}

/// "Since your last visit" and "This week".
struct VisitCard: View {
    let visit: OverviewModel.Visit

    var body: some View {
        VStack(alignment: .leading, spacing: 14) {
            if visit.fresh > 0 {
                HStack(alignment: .center, spacing: 12) {
                    Text("\(visit.fresh)").font(Theme.display(42)).inkTitle()
                    (Text(visit.fresh == 1 ? "new climb " : "new climbs ").font(Theme.text(15, .heavy)).foregroundStyle(Theme.text)
                     + Text(visit.sinceVisit ? "since your last visit" : "since last session").font(Theme.text(15)).foregroundStyle(Theme.text2))
                }
            } else {
                Text("Nothing new since your last visit").font(Theme.text(15, .medium)).foregroundStyle(Theme.text2)
            }
            DashedRule()
            HStack(alignment: .firstTextBaseline, spacing: 10) {
                Eyebrow(text: "This week")
                if visit.weekRuns > 0 {
                    Text(Stats.plural(visit.weekRuns, "climb")).font(Theme.text(15, .heavy)).foregroundStyle(Theme.text)
                    Text("\(visit.weekWins)W").font(Theme.text(14, .bold)).foregroundStyle(Theme.win)
                    + Text(" · ").font(Theme.text(14)).foregroundStyle(Theme.text3)
                    + Text("\(visit.weekRuns - visit.weekWins)L").font(Theme.text(14, .bold)).foregroundStyle(Theme.loss)
                } else {
                    Text("No climbs yet this week").font(Theme.text(15)).foregroundStyle(Theme.text2)
                }
            }
            if visit.weekRuns > 0 {
                RecordBar(wins: visit.weekWins, losses: visit.weekRuns - visit.weekWins).frame(height: 8)
            }
            if let best = visit.bestWin {
                (Text("Best win ").foregroundStyle(Theme.text2)
                 + Text("A\(best.ascension) ").foregroundStyle(Theme.gold)
                 + Text(Names.character(best.character)).foregroundStyle(Names.color(best.character)))
                    .font(Theme.text(13, .heavy))
                    .padding(.horizontal, 14)
                    .frame(height: 34)
                    .background(Capsule().fill(Theme.pageDeep))
            }
        }
        .padding(18)
        .frame(maxWidth: .infinity, alignment: .leading)
        .inkPanel()
    }
}

/// A win/loss bar, wins on the left.
struct RecordBar: View {
    let wins: Int
    let losses: Int

    var body: some View {
        GeometryReader { geo in
            let total = max(1, wins + losses)
            HStack(spacing: 2) {
                if wins > 0 { Capsule().fill(Theme.win).frame(width: max(6, geo.size.width * CGFloat(wins) / CGFloat(total) - 1)) }
                if losses > 0 { Capsule().fill(Theme.loss) }
            }
        }
        .accessibilityHidden(true)
    }
}

/// Win rate ring over the run totals, the best climber, ascension chips and
/// the last 20 climbs (views.js winRateHtml, stacked as on a phone).
struct WinRatePanel: View {
    let winRate: OverviewModel.WinRate

    var body: some View {
        VStack(alignment: .leading, spacing: 16) {
            ring.frame(maxWidth: .infinity).padding(.top, 4)
            Eyebrow(text: "Run history")
            HStack(alignment: .top, spacing: 28) {
                total("Runs", winRate.total, Theme.text)
                total("Wins", winRate.wins, Theme.win)
                total("Losses", winRate.total - winRate.wins, Theme.loss)
            }
            if let best = winRate.best {
                (Text("Best: ").foregroundStyle(Theme.text2)
                 + Text(Names.character(best.key)).foregroundStyle(Names.color(best.key)).font(Theme.text(14, .heavy))
                 + Text(" · \(Stats.fixed(best.winratePct))% over \(Stats.plural(best.runs, "run"))").foregroundStyle(Theme.text2))
                    .font(Theme.text(14, .medium))
            }
            HStack(spacing: 10) {
                if let high = winRate.highest { chip("Highest", "A\(high.level)", "· \(Stats.plural(high.runs, "run"))") }
                chip("Average", "A\(winRate.averageAscension)", nil)
            }
            if winRate.recent.count >= 2 {
                DashedRule().padding(.top, 2)
                trail
            }
        }
        .padding(20)
        .frame(maxWidth: .infinity, alignment: .leading)
        .inkPanel()
    }

    private var ring: some View {
        ZStack {
            Circle().stroke(Theme.pageDeep, lineWidth: 16)
            Circle()
                .trim(from: 0, to: min(1, max(0, winRate.winratePct / 100)))
                .stroke(Theme.gold, style: StrokeStyle(lineWidth: 16, lineCap: .round))
                .rotationEffect(.degrees(-90))
            Circle().stroke(Theme.ink, lineWidth: 2).padding(-9)
            Circle().stroke(Theme.ink, lineWidth: 2).padding(9)
            VStack(spacing: 0) {
                HStack(alignment: .firstTextBaseline, spacing: 1) {
                    Text(Stats.fixed(winRate.winratePct)).font(Theme.display(36))
                    Text("%").font(Theme.heading(18))
                }
                .foregroundStyle(Theme.gold)
                .shadow(color: Theme.ink, radius: 0, x: 2, y: 2)
                Text("WIN RATE").font(Theme.text(11, .heavy)).tracking(1.4).foregroundStyle(Theme.text2)
            }
        }
        .frame(width: 140, height: 140)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("Win rate \(Stats.fixed(winRate.winratePct)) percent")
    }

    private func total(_ label: String, _ value: Int, _ color: Color) -> some View {
        VStack(alignment: .leading, spacing: 2) {
            Text("\(value)").font(Theme.display(34)).foregroundStyle(color)
            Text(label.uppercased()).font(Theme.text(12, .heavy)).tracking(1.4).foregroundStyle(Theme.text2)
        }
        .accessibilityElement(children: .combine)
    }

    private func chip(_ lead: String, _ value: String, _ tail: String?) -> some View {
        (Text("\(lead) ").foregroundStyle(Theme.text)
         + Text(value).foregroundStyle(Theme.gold).font(Theme.text(14, .heavy))
         + Text(tail.map { " \($0)" } ?? "").foregroundStyle(Theme.text))
            .font(Theme.text(14, .semibold))
            .lineLimit(1)
            .padding(.horizontal, 16)
            .frame(height: 40)
            .background(Capsule().fill(Theme.pageDeep))
    }

    private var trail: some View {
        let recent = winRate.recent
        let wins = recent.filter(\.won).count
        let abandoned = recent.filter { !$0.won && $0.abandoned }.count
        return VStack(alignment: .leading, spacing: 12) {
            HStack(alignment: .firstTextBaseline) {
                Eyebrow(text: "Last \(recent.count) climbs")
                Spacer()
                Text("\(winRate.lastTen.wins)W · \(winRate.lastTen.count - winRate.lastTen.wins)L in the last \(winRate.lastTen.count)")
                    .font(Theme.text(13, .semibold)).foregroundStyle(Theme.text2)
            }
            Canvas { context, size in
                let n = recent.count
                let points = (0..<n).map { i in
                    CGPoint(x: 8 + CGFloat(i) * (size.width - 16) / CGFloat(max(1, n - 1)),
                            y: size.height / 2 + sin(CGFloat(i) * 0.95) * size.height * 0.24)
                }
                var thread = Path()
                thread.addLines(points)
                context.stroke(thread, with: .color(Theme.text3.opacity(0.7)), style: StrokeStyle(lineWidth: 1.5, dash: [2, 3]))
                for (i, run) in recent.enumerated() {
                    let newest = i == n - 1
                    let r: CGFloat = newest ? 7 : 5.5
                    let color = run.won ? Theme.win : run.abandoned ? Theme.text3 : Theme.loss
                    let dot = Path(ellipseIn: CGRect(x: points[i].x - r, y: points[i].y - r, width: 2 * r, height: 2 * r))
                    context.fill(dot, with: .color(color))
                    context.stroke(dot, with: .color(newest ? Theme.gold : Theme.ink), lineWidth: newest ? 2.5 : 1.5)
                }
            }
            .frame(height: 36)
            .accessibilityLabel("Last \(recent.count) runs, oldest first: \(wins) won, \(recent.count - wins - abandoned) lost\(abandoned > 0 ? ", \(abandoned) abandoned" : "").")
        }
    }
}

/// One row per climber, with an ascension picker (script.js characterSection).
struct CharacterPanel: View {
    let runs: [Run]
    @State private var level: Int?

    private var levels: [(level: Int, runs: Int)] {
        Dictionary(grouping: runs.filter(\.isLadder), by: \.ascension)
            .map { (level: $0.key, runs: $0.value.count) }
            .sorted { $0.level > $1.level }
    }

    private var rows: [OverviewModel.CharacterRow] {
        let shown = level.map { wanted in runs.filter { $0.isLadder && $0.ascension == wanted } } ?? runs
        return OverviewModel.characterRows(shown, report: Report(runs: shown))
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            Eyebrow(text: "By character")
            Eyebrow(text: "Ascension").padding(.top, 2)
            Menu {
                Picker("Ascension", selection: $level) {
                    Text("All ascensions").tag(Int?.none)
                    ForEach(levels, id: \.level) { item in
                        Text("A\(item.level) · \(Stats.plural(item.runs, "run"))").tag(Optional(item.level))
                    }
                }
            } label: {
                HStack {
                    Text(level.map { "A\($0)" } ?? "All ascensions").font(Theme.text(16, .semibold)).foregroundStyle(Theme.text)
                    Spacer()
                    Image(systemName: "chevron.down").font(.system(size: 13, weight: .bold)).foregroundStyle(Theme.text2)
                }
                .padding(.horizontal, 18)
                .frame(height: 48)
                .background(Capsule().fill(Theme.pageDeep))
            }
            .padding(.bottom, 4)
            ForEach(rows) { CharacterBanner(row: $0, filtered: level != nil) }
        }
        .padding(20)
        .inkPanel()
        .sensoryFeedback(.selection, trigger: level)
    }
}

struct CharacterBanner: View {
    let row: OverviewModel.CharacterRow
    var filtered = false

    var body: some View {
        let color = Names.color(row.key)
        let played = row.runs > 0
        HStack(spacing: 14) {
            ArtImage([Names.figure(row.key)])
                .padding(4)
                .frame(width: 56, height: 56)
                .background(color.opacity(played ? 0.9 : 0.45))
                .clipShape(RoundedRectangle(cornerRadius: 6, style: .continuous))
                .overlay(RoundedRectangle(cornerRadius: 6, style: .continuous).strokeBorder(Theme.ink, lineWidth: Theme.outline))
            VStack(alignment: .leading, spacing: 3) {
                Text(Names.character(row.key)).font(Theme.text(15, .heavy)).foregroundStyle(played ? Theme.text : Theme.text2)
                if played {
                    Text("\(row.wins)W · \(row.runs - row.wins)L · \(Stats.plural(row.runs, "run"))")
                        .font(Theme.text(13, .medium)).foregroundStyle(Theme.text2)
                } else {
                    Text(filtered ? "No runs" : "No runs yet").font(Theme.text(13, .medium)).foregroundStyle(Theme.text3)
                }
                if row.streak >= 2 {
                    Label("\(row.streak) in a row", systemImage: "flame.fill")
                        .font(Theme.text(12, .heavy))
                        .foregroundStyle(Theme.accent)
                }
            }
            Spacer(minLength: 4)
            if played {
                HStack(alignment: .firstTextBaseline, spacing: 1) {
                    Text(Stats.fixed(row.winratePct)).font(Theme.display(28))
                    Text("%").font(Theme.heading(15))
                }
                .foregroundStyle(color)
            } else {
                Capsule().fill(color.opacity(0.6)).frame(width: 22, height: 3)
            }
        }
        .padding(10)
        .padding(.trailing, 6)
        .background(RoundedRectangle(cornerRadius: Theme.radius, style: .continuous).fill(Theme.pageDeep))
        .overlay(RoundedRectangle(cornerRadius: Theme.radius, style: .continuous).strokeBorder(Theme.ink, lineWidth: Theme.outline))
        .opacity(played ? 1 : 0.62)
        .accessibilityElement(children: .combine)
    }
}

/// The relics the player wins with most, one row each.
struct RelicList: View {
    let relics: [Report.RelicBucket]

    var body: some View {
        VStack(spacing: 14) {
            ForEach(relics, id: \.id) { relic in
                HStack(spacing: 14) {
                    ArtImage(Names.relicArt(relic.id))
                        .frame(width: 38, height: 38)
                        .frame(width: 52, height: 52)
                        .background(Circle().fill(Theme.ink))
                    VStack(alignment: .leading, spacing: 3) {
                        Text(Names.relic(relic.id)).font(Theme.text(15, .heavy)).foregroundStyle(Theme.text)
                        Text("\(Stats.plural(relic.wins, "win")) · \(Stats.plural(relic.runs, "run"))")
                            .font(Theme.text(13, .medium)).foregroundStyle(Theme.text2)
                    }
                    Spacer(minLength: 4)
                    Text("\(Stats.fixed(relic.winrate * 100))%").font(Theme.display(26)).foregroundStyle(Theme.win)
                }
                .padding(.horizontal, 14)
                .padding(.vertical, 12)
                .inkPanel(radius: Theme.radius)
                .accessibilityElement(children: .combine)
            }
        }
    }
}
