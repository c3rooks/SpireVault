import SwiftUI

/// Ascensions: a tower of levels lit by your climbs, the five difficulty
/// tiers, and every level's modifier (views-ascensions.js).
struct AscensionsScreen: View {
    @Environment(AppModel.self) private var app
    @State private var filter = SpireFilter.load()
    @State private var open: Int?

    var body: some View {
        let all = app.runs.runs
        let model = AscensionModel(runs: all, filter: filter)
        let blitz = model.filter.ladder == "blitz"
        ScrollViewReader { proxy in
            TabPage(title: "Ascensions", subtitle: "Win rate by ascension level.", pushed: true) {
                VStack(alignment: .leading, spacing: 22) {
                    filters(all: all, model: model)
                    if model.hiddenAbove > 0 {
                        (Text("\(model.hiddenAbove)").bold() + Text(" additional level\(model.hiddenAbove == 1 ? "" : "s") detected above the Early Access cap of A10. Hidden until we update this view."))
                            .font(Theme.text(14)).foregroundStyle(Theme.text2)
                    }
                    SpireTower(model: model) { level in
                        guard !blitz else { return }
                        withAnimation(.spring(response: 0.35, dampingFraction: 0.85)) { open = level }
                        withAnimation { proxy.scrollTo("level-\(level)", anchor: .top) }
                    }
                    if blitz { blitzNote(model) } else { tiers(model) }
                    if !blitz { breakdown(model) }
                }
            }
        }
        .onChange(of: filter) { _, now in now.save() }
        .sensoryFeedback(.selection, trigger: filter)
    }

    // MARK: Filters

    private func filters(all: [Run], model: AscensionModel) -> some View {
        let f = model.filter
        let hasBlitz = all.contains { $0.offLadderMode == "blitz" }
        let hasCoop = all.contains(where: \.isCoop)
        let available = Set(AscensionModel.ladderRuns(all, ladder: f.ladder, party: f.party).map(\.character))
        return VStack(alignment: .leading, spacing: 14) {
            ChipRow(title: "Climber", choices: [("all", "All")] + Names.roster.map { ($0, Names.character($0)) },
                    selected: f.character, disabled: Set(Names.roster.filter { !available.contains($0) }), dots: true) { filter.character = $0 }
            if hasBlitz {
                ChipRow(title: "Ladder", choices: [("standard", "Standard"), ("blitz", "Blitz")], selected: f.ladder) { filter.ladder = $0 }
            }
            if hasCoop {
                let parties = [("all", "All")] + (all.contains { !$0.isCoop } ? [("solo", "Solo")] : []) + [("coop", "Co-op")]
                ChipRow(title: "Party", choices: parties, selected: f.party) { filter.party = $0 }
            }
            if !f.label.isEmpty {
                let total = f.character == "all" && f.party == "all" ? nil : AscensionModel.ladderRuns(all, ladder: f.ladder, party: "all").count
                HStack {
                    (Text("Showing ") + Text(f.label).bold() + Text(" · ") + Text(total.map { "\(model.runs.count) of \($0) runs" } ?? Stats.plural(model.runs.count, "run")))
                        .font(Theme.text(14)).foregroundStyle(Theme.text)
                    Spacer()
                    Button("Clear") { filter = SpireFilter() }.font(Theme.text(14, .heavy)).foregroundStyle(Theme.gold)
                }
            }
        }
        .padding(18)
        .inkPanel()
    }

    // MARK: Tiers

    private func tiers(_ model: AscensionModel) -> some View {
        VStack(alignment: .leading, spacing: 14) {
            Text("Difficulty tiers").font(Theme.heading(24)).foregroundStyle(Theme.text)
            Text("Five bands, from first clear to the ceiling").font(Theme.text(14)).foregroundStyle(Theme.text2)
            ForEach(AscensionInfo.shared.tiers.filter { ($0.band.first ?? 0) <= AscensionModel.cap }, id: \.key) { tier in
                let rows = model.levels.filter { tier.band.count == 2 && tier.band[0] <= $0.level && $0.level <= tier.band[1] }
                let runs = rows.reduce(0) { $0 + $1.runs }, wins = rows.reduce(0) { $0 + $1.wins }
                let color = Self.tierColor(tier.key)
                HStack(alignment: .top, spacing: 14) {
                    Capsule().fill(color).frame(width: 5)
                    VStack(alignment: .leading, spacing: 6) {
                        HStack(spacing: 10) {
                            Text(tier.label).font(Theme.heading(19)).foregroundStyle(color)
                            Text(tier.band[0] == tier.band[1] ? "A\(tier.band[0])" : "A\(tier.band[0])–A\(tier.band[1])")
                                .font(Theme.text(13, .heavy)).foregroundStyle(Theme.text)
                                .padding(.horizontal, 9).frame(height: 24).background(Capsule().fill(Theme.surface2))
                        }
                        if runs > 0 {
                            (Text("\(Stats.fixed(Double(wins) / Double(runs) * 100))%").bold() + Text(" · \(wins)W / \(Stats.plural(runs, "run"))"))
                                .font(Theme.text(14)).foregroundStyle(Theme.text)
                        } else {
                            Text("No runs yet").font(Theme.text(14)).foregroundStyle(Theme.text3)
                        }
                        Text(tier.blurb).font(Theme.text(14)).foregroundStyle(Theme.text2).fixedSize(horizontal: false, vertical: true)
                    }
                }
                .padding(14)
                .frame(maxWidth: .infinity, alignment: .leading)
                .background(RoundedRectangle(cornerRadius: Theme.radius, style: .continuous).fill(Theme.pageDeep))
            }
        }
        .padding(18)
        .inkPanel()
    }

    private func blitzNote(_ model: AscensionModel) -> some View {
        VStack(alignment: .leading, spacing: 10) {
            Text("Blitz ladder").font(Theme.heading(24)).foregroundStyle(Theme.text)
            Text("Its own levels, apart from A0–A10").font(Theme.text(14)).foregroundStyle(Theme.text2)
            if model.record.runs > 0 {
                (Text("\(Stats.fixed(Double(model.record.wins) / Double(model.record.runs) * 100))%").bold() + Text(" · \(model.record.wins)W / \(Stats.plural(model.record.runs, "Blitz run"))"))
                    .font(Theme.text(14)).foregroundStyle(Theme.text)
            }
            Text("Blitz has its own ascension levels, shared by every character, so these runs never count toward your standard climb. SpireVault does not describe Blitz modifiers yet; the in-game level select lists them.")
                .font(Theme.text(14)).foregroundStyle(Theme.text2)
        }
        .padding(18)
        .inkPanel()
    }

    // MARK: Breakdown

    private func breakdown(_ model: AscensionModel) -> some View {
        VStack(alignment: .leading, spacing: 12) {
            SectionTitle(title: "Detailed breakdown", sub: model.filter.character == "all" ? "Open a level for its modifier and your climbers there" : "Open a level for its modifier")
            Text("Slay the Spire 2 is in Early Access — modifiers can shift between patches. Confirm live details on the in-game level-select screen.")
                .font(Theme.text(13)).foregroundStyle(Theme.text3)
            ForEach(model.levels) { row in
                LevelRow(row: row, model: model, open: Binding(get: { open == row.level }, set: { open = $0 ? row.level : nil }))
                    .id("level-\(row.level)")
            }
        }
    }

    static func tierColor(_ key: String) -> Color {
        switch key {
        case "standard": return Theme.win
        case "early": return Theme.gold
        case "mid": return Color(hex: 0xFF9858)
        case "expert": return Theme.loss
        case "master": return Theme.violet
        case "blitz": return Theme.info
        default: return Theme.text3
        }
    }
}

/// The spire: a roof, the levels as storeys (highest on top, each narrower),
/// and a plinth. Lit storeys show a win rate; your peak carries a flag.
private struct SpireTower: View {
    let model: AscensionModel
    let tap: (Int) -> Void

    var body: some View {
        let lit = model.levels.filter { $0.runs > 0 }.count
        let blitz = model.filter.ladder == "blitz"
        let who = [model.filter.character == "all" ? nil : Names.character(model.filter.character), blitz ? "Blitz" : nil].compactMap { $0 }.joined(separator: " · ")
        let litText = "\(lit) of \(model.levels.count) levels lit\(blitz ? "" : " · tap one for its modifier")"
        VStack(alignment: .leading, spacing: 14) {
            Text("Ascension spire").font(Theme.heading(24)).foregroundStyle(Theme.text)
            Text(lit > 0 ? (who.isEmpty ? litText : "\(who) · \(litText)")
                 : (model.filter.label.isEmpty ? "No ascension runs yet — every level is unlit" : "No ascension runs match this filter"))
                .font(Theme.text(14)).foregroundStyle(Theme.text2)
            VStack(spacing: 6) {
                ZStack(alignment: .top) {
                    Triangle().fill(Theme.surface2).overlay(Triangle().stroke(Theme.ink, lineWidth: Theme.outline))
                        .frame(width: 180, height: 70)
                    Image(systemName: "flag.fill").font(.system(size: 18)).foregroundStyle(Theme.gold).offset(x: 8, y: -16)
                }
                .padding(.top, 14)
                ForEach(model.levels.reversed()) { row in
                    storey(row, index: row.level, blitz: blitz)
                }
                RoundedRectangle(cornerRadius: 4).fill(Color(hex: 0x7A6240)).frame(height: 14)
                    .overlay(RoundedRectangle(cornerRadius: 4).strokeBorder(Theme.ink, lineWidth: Theme.outline))
            }
        }
        .padding(18)
        .inkPanel()
    }

    private func storey(_ row: AscensionModel.Row, index: Int, blitz: Bool) -> some View {
        let tier = blitz ? "blitz" : (AscensionInfo.shared.tier(for: row.level)?.key ?? "unknown")
        let color = AscensionsScreen.tierColor(tier)
        let peak = model.peak == row.level
        let lit = row.runs > 0
        return Button { tap(row.level) } label: {
            HStack(spacing: 10) {
                Text("A\(row.level)").font(Theme.heading(15)).foregroundStyle(Theme.ink)
                    .frame(width: 46, height: 30).background(RoundedRectangle(cornerRadius: 6).fill(lit ? color : Theme.text3))
                    .overlay(RoundedRectangle(cornerRadius: 6).strokeBorder(Theme.ink, lineWidth: 1.5))
                if lit {
                    Spacer(minLength: 4)
                    HStack(alignment: .firstTextBaseline, spacing: 1) {
                        Text(Stats.fixed(row.winrate * 100)).font(Theme.display(22))
                        Text("%").font(Theme.heading(12))
                    }
                    .foregroundStyle(color)
                    Text(Stats.plural(row.runs, "run")).font(Theme.text(13, .bold)).foregroundStyle(Theme.text).frame(minWidth: 52, alignment: .trailing)
                } else {
                    Spacer()
                    Label("Unlit", systemImage: "lock.fill").font(Theme.text(13, .heavy)).foregroundStyle(Theme.text3)
                }
            }
            .padding(.horizontal, 10)
            .frame(height: 46)
            .background(alignment: .leading) {
                GeometryReader { geo in
                    Rectangle().fill(color.opacity(lit ? 0.16 : 0)).frame(width: geo.size.width * CGFloat(row.winrate))
                }
            }
            .background(Theme.pageDeep)
            .clipShape(RoundedRectangle(cornerRadius: 8, style: .continuous))
            .overlay(RoundedRectangle(cornerRadius: 8, style: .continuous).strokeBorder(peak ? Theme.gold : Theme.line, lineWidth: peak ? 2.5 : 1.5))
            .overlay(alignment: .topTrailing) {
                if peak {
                    Text("Your peak").font(Theme.text(11, .heavy)).foregroundStyle(Theme.ink)
                        .padding(.horizontal, 8).frame(height: 20).background(Capsule().fill(Theme.gold))
                        .overlay(Capsule().strokeBorder(Theme.ink, lineWidth: 1.2)).offset(x: -6, y: -10)
                }
            }
            .padding(.horizontal, CGFloat(index) * 6.5)
        }
        .buttonStyle(.plain)
        .disabled(blitz)
        .accessibilityLabel(lit
            ? "A\(row.level): \(Stats.fixed(row.winrate * 100)) percent win rate, \(Stats.plural(row.wins, "win")) over \(Stats.plural(row.runs, "run")). Show the A\(row.level) modifier."
            : "A\(row.level): no runs yet.")
    }
}

private struct Triangle: Shape {
    func path(in rect: CGRect) -> Path {
        Path { p in
            p.move(to: CGPoint(x: rect.midX, y: rect.minY))
            p.addLine(to: CGPoint(x: rect.maxX, y: rect.maxY))
            p.addLine(to: CGPoint(x: rect.minX, y: rect.maxY))
            p.closeSubpath()
        }
    }
}

/// One level of the breakdown; opens to its modifier and your climbers there.
private struct LevelRow: View {
    let row: AscensionModel.Row
    let model: AscensionModel
    @Binding var open: Bool

    var body: some View {
        let info = AscensionInfo.shared.level(row.level)
        let tier = AscensionInfo.shared.tier(for: row.level)
        let color = AscensionsScreen.tierColor(tier?.key ?? "unknown")
        VStack(alignment: .leading, spacing: 0) {
            Button { withAnimation(.spring(response: 0.32, dampingFraction: 0.85)) { open.toggle() } } label: {
                HStack(spacing: 12) {
                    Text("A\(row.level)").font(Theme.heading(15)).foregroundStyle(Theme.ink)
                        .frame(width: 46, height: 30).background(RoundedRectangle(cornerRadius: 6).fill(color))
                        .overlay(RoundedRectangle(cornerRadius: 6).strokeBorder(Theme.ink, lineWidth: 1.5))
                    VStack(alignment: .leading, spacing: 4) {
                        Text(info?.title ?? tier?.label ?? "Level \(row.level)").font(Theme.text(15, .heavy)).foregroundStyle(Theme.text)
                        Text(info?.modifier ?? tier?.label ?? "").font(Theme.text(12, .semibold)).foregroundStyle(color).lineLimit(1)
                        if row.runs > 0 {
                            HStack(spacing: 8) {
                                RankBar(value: row.winrate, color: color, height: 6)
                                Text("\(Stats.fixed(row.winrate * 100))%").font(Theme.text(13, .heavy)).foregroundStyle(Theme.text)
                                Text("\(row.wins)W / \(Stats.plural(row.runs, "run"))").font(Theme.text(12)).foregroundStyle(Theme.text2).fixedSize()
                            }
                        } else {
                            Text("No runs yet").font(Theme.text(13)).foregroundStyle(Theme.text3)
                        }
                    }
                    Image(systemName: "chevron.down").font(.system(size: 13, weight: .heavy)).foregroundStyle(open ? Theme.gold : Theme.text2)
                        .rotationEffect(.degrees(open ? 180 : 0))
                }
                .padding(14)
                .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            if open {
                VStack(alignment: .leading, spacing: 12) {
                    DashedRule()
                    (Text("[\(tier?.label ?? "Level")] ").foregroundStyle(color).bold() + Text(info?.detail ?? tier?.blurb ?? ""))
                        .font(Theme.text(14)).foregroundStyle(Theme.text)
                    if model.filter.character == "all", row.runs > 0 {
                        let climbers = model.climbers(at: row.level)
                        Text("Your climbers at A\(row.level)").font(Theme.text(13, .heavy)).foregroundStyle(Theme.text2)
                        ForEach(climbers.rows) { climber in
                            HStack(spacing: 8) {
                                Circle().fill(Names.color(climber.key)).frame(width: 8, height: 8)
                                Text(Names.character(climber.key)).font(Theme.text(13, .bold)).foregroundStyle(Theme.text).frame(width: 96, alignment: .leading)
                                RankBar(value: climber.winrate, color: Names.color(climber.key), height: 6)
                                Text("\(Stats.fixed(climber.winrate * 100))%").font(Theme.text(12, .heavy)).foregroundStyle(Theme.text).frame(width: 46, alignment: .trailing)
                                Text("\(climber.wins)W / \(climber.runs)").font(Theme.text(11)).foregroundStyle(Theme.text2).fixedSize()
                                if climber.streak >= 2 {
                                    Label("\(climber.streak)", systemImage: "flame.fill").font(Theme.text(11, .heavy)).foregroundStyle(Theme.accent)
                                }
                            }
                        }
                        if !climbers.untried.isEmpty {
                            Text("No runs here yet: \(climbers.untried.map(Names.character).joined(separator: ", "))")
                                .font(Theme.text(12)).foregroundStyle(Theme.text3)
                        }
                    }
                }
                .padding(.horizontal, 14).padding(.bottom, 14)
                .transition(.opacity)
            }
        }
        .background(RoundedRectangle(cornerRadius: Theme.radius, style: .continuous).fill(Theme.surface1))
        .overlay(RoundedRectangle(cornerRadius: Theme.radius, style: .continuous).strokeBorder(open ? color : Theme.ink, lineWidth: Theme.outline))
        .opacity(row.runs == 0 ? 0.72 : 1)
    }
}

/// A captioned row of chips (one choice at a time).
struct ChipRow: View {
    let title: String
    let choices: [(String, String)]
    let selected: String
    var disabled: Set<String> = []
    var dots = false
    let pick: (String) -> Void

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            Eyebrow(text: title)
            ScrollView(.horizontal) {
                HStack(spacing: 8) {
                    ForEach(choices, id: \.0) { id, label in
                        let on = selected == id
                        let off = disabled.contains(id)
                        Button { if !off { pick(id) } } label: {
                            HStack(spacing: 7) {
                                if dots && id != "all" { Circle().fill(Names.color(id)).frame(width: 8, height: 8) }
                                Text(label).font(Theme.text(15, on ? .heavy : .semibold))
                            }
                            .foregroundStyle(on ? Theme.onPaper : (off ? Theme.text3 : Theme.text))
                            .padding(.horizontal, 16).frame(height: 44)
                            .background(Capsule().fill(on ? Theme.gold : Theme.pageDeep))
                            .overlay(Capsule().strokeBorder(on ? Theme.ink : .clear, lineWidth: Theme.outline))
                            .opacity(off ? 0.5 : 1)
                        }
                        .buttonStyle(.plain)
                        .disabled(off)
                        .accessibilityAddTraits(on ? .isSelected : [])
                    }
                }
                .padding(.vertical, 2)
            }
            .scrollIndicators(.hidden)
        }
    }
}
