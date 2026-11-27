import SwiftUI

/// One climb's details on parchment: who, how it ended, the path walked,
/// relics, the final deck and the card picks (views-runs.js runDetailHtml).
struct RunSheet: View {
    let run: Run
    @Environment(\.dismiss) private var dismiss
    @State private var copied = false

    var body: some View {
        VStack(spacing: 0) {
            HStack {
                Text("Run details").font(Theme.display(22)).foregroundStyle(Theme.onPaper)
                Spacer()
                Button { dismiss() } label: {
                    Image(systemName: "xmark").font(.system(size: 16, weight: .heavy)).foregroundStyle(Theme.onPaper).frame(width: 46, height: 46)
                }
                .buttonStyle(InkSquareStyle(fill: Theme.paper))
                .accessibilityLabel("Close")
            }
            .padding(.horizontal, 20).padding(.vertical, 12)
            .background(Theme.accent.opacity(0.92))
            .overlay(alignment: .bottom) { Rectangle().fill(Theme.ink).frame(height: Theme.outline) }

            ScrollView {
                VStack(alignment: .leading, spacing: 22) {
                    hero
                    stats
                    if run.path.contains(where: { !$0.isEmpty }) { divider; PathSection(run: run) }
                    if !run.relics.isEmpty { divider; relics }
                    if !run.deckAtEnd.isEmpty { divider; deck }
                    if !run.cardPicks.isEmpty { divider; picks }
                }
                .padding(20)
            }
            .scrollIndicators(.hidden)

            HStack(spacing: 10) {
                ShareLink(item: URL(string: RunsLogic.link(run))!, message: Text("\(Names.character(run.character)) \(Stats.ascText(run)) · \(RunsLogic.fate(run))")) {
                    Label("Share this run", systemImage: "square.and.arrow.up").font(Theme.text(15, .heavy)).foregroundStyle(Theme.ink)
                        .frame(maxWidth: .infinity, minHeight: 48).inkPanel(Theme.accent, radius: Theme.radius, shadow: 3)
                }
                Button {
                    UIPasteboard.general.string = RunsLogic.link(run)
                    copied = true
                } label: {
                    Label(copied ? "Copied!" : "Copy link", systemImage: "link").font(Theme.text(15, .heavy)).foregroundStyle(Theme.onPaper)
                        .padding(.horizontal, 14).frame(minHeight: 48)
                }
                .buttonStyle(InkSquareStyle(fill: Theme.paper2))
                .task(id: copied) { if copied { try? await Task.sleep(for: .seconds(1.4)); copied = false } }
            }
            .padding(.horizontal, 20).padding(.vertical, 12)
            .background(Theme.paper)
            .overlay(alignment: .top) { Rectangle().fill(Theme.ink.opacity(0.15)).frame(height: 1) }
        }
        .background(Theme.paper)
    }

    private var divider: some View {
        DashedRule(color: Theme.onPaper2.opacity(0.35))
    }

    private var hero: some View {
        let result = RunsLogic.result(run)
        return VStack(alignment: .leading, spacing: 14) {
            HStack(alignment: .top, spacing: 16) {
                ZStack(alignment: .bottom) {
                    StripedPlate(color: Names.color(run.character))
                    ArtImage([Names.figure(run.character)]).padding(.top, 8).padding(.horizontal, 6)
                }
                .frame(width: 100, height: 100)
                .clipShape(RoundedRectangle(cornerRadius: Theme.radius, style: .continuous))
                .overlay(RoundedRectangle(cornerRadius: Theme.radius, style: .continuous).strokeBorder(Theme.ink, lineWidth: Theme.outline))
                .shadow(color: Theme.ink, radius: 0, x: 3, y: 3)
                VStack(alignment: .leading, spacing: 5) {
                    Text(run.endedAt.formatted(date: .abbreviated, time: .shortened)).font(Theme.text(14, .bold)).foregroundStyle(Theme.onPaper2)
                    HStack(spacing: 10) {
                        Text(Names.character(run.character)).font(Theme.display(32)).foregroundStyle(Theme.onPaper)
                        Text(Stats.ascText(run)).font(Theme.text(14, .heavy)).foregroundStyle(Theme.gold)
                            .padding(.horizontal, 10).frame(height: 26).background(Capsule().fill(Theme.ink))
                    }
                    Text(RunsLogic.fate(run)).font(Theme.text(15, .heavy)).foregroundStyle(Theme.onPaper)
                    if let seed = run.seed, !seed.isEmpty {
                        (Text("Seed ") + Text(seed).bold()).font(Theme.text(14)).foregroundStyle(Theme.onPaper2)
                            .textSelection(.enabled)
                    }
                }
            }
            Stamp(text: RunsLogic.stamp(result), result: result, onPaper: true).scaleEffect(1.25, anchor: .leading).padding(.vertical, 6)
        }
    }

    private var stats: some View {
        let cells: [(String, String)] = [
            ("Floor", run.floorReached > 0 ? "\(run.floorReached)" : "—"),
            ("Time", RunsLogic.playTime(run.playTimeSeconds)),
            ("Deck", "\(run.deckAtEnd.count)"),
            ("Relics", "\(run.relics.count)"),
            ("Choices", "\(run.cardPicks.count)"),
        ]
        return LazyVGrid(columns: Array(repeating: GridItem(.flexible(), spacing: 10), count: 3), spacing: 10) {
            ForEach(cells, id: \.0) { label, value in
                VStack(spacing: 2) {
                    Text(value).font(Theme.display(26)).foregroundStyle(Theme.onPaper)
                    Text(label.uppercased()).font(Theme.text(12, .heavy)).tracking(1.4).foregroundStyle(Theme.onPaper2)
                }
                .frame(maxWidth: .infinity, minHeight: 70)
                .background(RoundedRectangle(cornerRadius: Theme.radius, style: .continuous).fill(Theme.paper2))
                .overlay(RoundedRectangle(cornerRadius: Theme.radius, style: .continuous).strokeBorder(Theme.ink, lineWidth: Theme.outline))
                .accessibilityElement(children: .combine)
            }
        }
    }

    private func heading(_ title: String, _ count: String) -> some View {
        HStack {
            Text(title).font(Theme.display(26)).foregroundStyle(Theme.onPaper)
            Spacer()
            Text(count).font(Theme.text(14, .heavy)).foregroundStyle(Theme.onPaper)
                .padding(.horizontal, 12).frame(height: 30)
                .overlay(Capsule().strokeBorder(Theme.ink, lineWidth: Theme.outline))
        }
    }

    private var relics: some View {
        VStack(alignment: .leading, spacing: 14) {
            heading("Relics", "\(run.relics.count)")
            LazyVGrid(columns: Array(repeating: GridItem(.flexible(), spacing: 8), count: 4), spacing: 14) {
                ForEach(Array(run.relics.enumerated()), id: \.offset) { _, relic in
                    VStack(spacing: 6) {
                        ArtImage(Names.relicArt(relic)).frame(width: 42, height: 42)
                            .frame(width: 58, height: 58)
                            .background(Circle().fill(Theme.paper2))
                            .overlay(Circle().strokeBorder(Theme.ink, lineWidth: Theme.outline))
                        Text(Names.relic(relic)).font(Theme.text(11, .bold)).foregroundStyle(Theme.onPaper)
                            .multilineTextAlignment(.center).lineLimit(2)
                    }
                    .accessibilityElement(children: .combine)
                }
            }
        }
    }

    private var deck: some View {
        let groups = RunsLogic.deck(run.deckAtEnd)
        return VStack(alignment: .leading, spacing: 14) {
            heading("Final deck", Stats.plural(run.deckAtEnd.count, "card"))
            LazyVGrid(columns: Array(repeating: GridItem(.flexible(), spacing: 8), count: 4), spacing: 12) {
                ForEach(groups) { group in
                    let name = Names.card(group.base) + (group.upgraded ? "+" : "")
                    ZStack(alignment: .topTrailing) {
                        ArtImage(Names.cardArt(group.raw)).aspectRatio(205.0 / 256.0, contentMode: .fit)
                            .background(RoundedRectangle(cornerRadius: 6).fill(Theme.paper2))
                            .overlay(alignment: .bottom) {
                                if Names.cardArt(group.raw).isEmpty {
                                    Text(name).font(Theme.text(10, .heavy)).foregroundStyle(Theme.onPaper).padding(4)
                                }
                            }
                        if group.count > 1 {
                            Text("×\(group.count)").font(Theme.text(12, .heavy)).foregroundStyle(Theme.paper)
                                .padding(.horizontal, 6).frame(height: 20).background(Capsule().fill(Theme.ink))
                                .offset(x: 4, y: -4)
                        }
                    }
                    .accessibilityLabel(group.count > 1 ? "\(name), \(group.count) copies" : name)
                }
            }
        }
    }

    private var picks: some View {
        VStack(alignment: .leading, spacing: 12) {
            heading("Card picks by floor", Stats.plural(run.cardPicks.count, "choice"))
            ForEach(Array(run.cardPicks.prefix(60).enumerated()), id: \.offset) { _, pick in
                let picked = pick.picked.map(Names.card)
                let skipped = pick.skipped.map(Names.card).filter { $0 != picked }
                HStack(alignment: .firstTextBaseline, spacing: 12) {
                    Text("F\(pick.floor)").font(Theme.text(13, .heavy)).foregroundStyle(Theme.onPaper2).frame(width: 36, alignment: .leading)
                    VStack(alignment: .leading, spacing: 2) {
                        if let picked { Text(picked).font(Theme.text(15, .heavy)).foregroundStyle(Theme.onPaper) }
                        else { Text("Skipped all").font(Theme.text(15).italic()).foregroundStyle(Theme.onPaper2) }
                        if !skipped.isEmpty {
                            Text("over \(skipped.joined(separator: " · "))").font(Theme.text(13)).foregroundStyle(Theme.onPaper2)
                        }
                    }
                }
                .accessibilityElement(children: .combine)
            }
        }
    }
}

/// "The path you took": every room, act by act, as the site's map icons.
private struct PathSection: View {
    let run: Run

    var body: some View {
        let total = run.path.reduce(0) { $0 + $1.count }
        VStack(alignment: .leading, spacing: 16) {
            HStack {
                Text("The path you took").font(Theme.display(26)).foregroundStyle(Theme.onPaper)
                Spacer()
                Text(Stats.plural(total, "room")).font(Theme.text(14, .heavy)).foregroundStyle(Theme.onPaper)
                    .padding(.horizontal, 12).frame(height: 30)
                    .overlay(Capsule().strokeBorder(Theme.ink, lineWidth: Theme.outline))
            }
            Text("Every room you walked through, read from your .run file. The save only records rooms you visited, so the branches you skipped are not drawn.")
                .font(Theme.text(14)).foregroundStyle(Theme.onPaper2)
            let acts = run.path.enumerated().filter { !$0.element.isEmpty }
            ForEach(acts, id: \.offset) { index, rooms in
                let start = run.path.prefix(index).reduce(0) { $0 + $1.count }
                let lastAct = index == acts.last?.offset
                VStack(alignment: .leading, spacing: 10) {
                    HStack(spacing: 12) {
                        Text(index < RunsLogic.numerals.count ? RunsLogic.numerals[index] : "\(index + 1)")
                            .font(Theme.heading(14)).foregroundStyle(Theme.paper)
                            .frame(width: 34, height: 34).background(Circle().fill(Theme.ink))
                        (Text("Act \(index + 1) ").font(Theme.text(16, .heavy)).foregroundStyle(Theme.onPaper)
                         + Text(RunsLogic.actNames[index + 1] ?? "Beyond").font(Theme.heading(18)).foregroundStyle(Theme.onPaper2))
                    }
                    Text(RunsLogic.actSummary(rooms)).font(Theme.text(13, .bold)).foregroundStyle(Theme.onPaper2).padding(.leading, 46)
                    FlowLayout(spacing: 6) {
                        ForEach(Array(rooms.enumerated()), id: \.offset) { i, room in
                            let isLast = lastAct && i == rooms.count - 1
                            VStack(spacing: 2) {
                                ArtImage([RunsLogic.roomIcon(room)])
                                    .frame(width: room == .boss ? 38 : 30, height: room == .boss ? 38 : 30)
                                    .frame(width: room == .boss ? 50 : 42, height: room == .boss ? 50 : 42)
                                    .background(Circle().fill(room == .elite ? Color(hex: 0xF4B7A8) : room == .boss ? Color(hex: 0xD9C2F0) : Theme.paper2))
                                    .overlay(Circle().strokeBorder(Theme.ink, lineWidth: Theme.outline))
                                    .overlay(alignment: .topTrailing) {
                                        if isLast {
                                            Image(systemName: run.won ? "crown.fill" : run.wasAbandoned ? "flag.fill" : "xmark")
                                                .font(.system(size: 10, weight: .black)).foregroundStyle(Theme.paper)
                                                .frame(width: 20, height: 20)
                                                .background(Circle().fill(run.won ? Color(hex: 0x2E8B57) : Theme.loss))
                                                .offset(x: 5, y: -5)
                                        }
                                    }
                                Text("\(start + i + 1)").font(Theme.text(11, .heavy)).foregroundStyle(Theme.onPaper2)
                            }
                            .accessibilityElement(children: .ignore)
                            .accessibilityLabel("Floor \(start + i + 1) · \(RunsLogic.roomLabel(room).one)\(isLast ? (run.won ? " · Victory" : run.wasAbandoned ? " · Abandoned here" : " · Fell here") : "")")
                        }
                    }
                }
            }
        }
    }
}
