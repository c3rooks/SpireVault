import SwiftUI

/// A climber's codex page: the card, the player's record with them, the
/// tagline and four folds (views-characters.js characterCodexHtml).
struct CodexSheet: View {
    let key: String
    let bucket: Report.CharacterBucket?

    @Environment(\.dismiss) private var dismiss
    @State private var openFold: String? = "Playstyle"

    var body: some View {
        let info = CharacterInfo.of(key)
        let label = Names.character(key)
        ScrollView {
            VStack(alignment: .leading, spacing: 20) {
                HStack {
                    Eyebrow(text: "Codex page")
                    Spacer()
                    Button { dismiss() } label: {
                        Image(systemName: "xmark").font(.system(size: 16, weight: .heavy)).foregroundStyle(Theme.text).frame(width: 44, height: 44)
                    }
                    .buttonStyle(InkSquareStyle())
                    .accessibilityLabel("Close the \(label) codex page")
                }
                card(info, label: label)
                RecordBlock(label: label, bucket: bucket, color: Names.color(key))
                if let info {
                    Text(info.tagline).font(Theme.heading(19)).inkTitle(shadow: 2).fixedSize(horizontal: false, vertical: true)
                    fold("Playstyle", symbol: "figure.fencing", hint: info.isRated ? "Aggression \(info.playstyle.aggression)/5 · Complexity \(info.playstyle.complexity)/5" : "Not rated yet") {
                        VStack(alignment: .leading, spacing: 14) {
                            Text(info.summary).font(Theme.text(15)).foregroundStyle(Theme.text).lineSpacing(3)
                            if info.isRated {
                                gauge("Aggression", info.playstyle.aggression)
                                gauge("Complexity", info.playstyle.complexity)
                            }
                        }
                    }
                    fold("Archetypes", symbol: "arrow.triangle.branch", hint: info.archetypes.joined(separator: " · ")) {
                        FlowChips(items: info.archetypes, color: Names.color(key))
                    }
                    fold("Core mechanics", symbol: "gearshape.fill", hint: Stats.plural(info.mechanics.count, "mechanic")) {
                        VStack(alignment: .leading, spacing: 12) {
                            ForEach(info.mechanics, id: \.self) { mechanic in
                                (Text(mechanic.title + " ").font(Theme.text(15, .heavy)).foregroundStyle(Theme.text)
                                 + Text(mechanic.detail).font(Theme.text(15)).foregroundStyle(Theme.text2))
                                    .lineSpacing(2)
                            }
                        }
                    }
                    fold("Climbing tips", symbol: "scroll.fill", hint: Stats.plural(info.tips.count, "tip")) {
                        VStack(alignment: .leading, spacing: 10) {
                            ForEach(Array(info.tips.enumerated()), id: \.offset) { index, tip in
                                HStack(alignment: .firstTextBaseline, spacing: 10) {
                                    Text("\(index + 1).").font(Theme.text(15, .heavy)).foregroundStyle(Names.color(key))
                                    Text(tip).font(Theme.text(15)).foregroundStyle(Theme.text).lineSpacing(2)
                                }
                            }
                        }
                    }
                } else {
                    Text("No codex entry for \(label) yet — the guide arrives with the next update.")
                        .font(Theme.text(15)).foregroundStyle(Theme.text2)
                }
            }
            .padding(20)
        }
        .scrollIndicators(.hidden)
        .background(Theme.page)
    }

    private func card(_ info: CharacterInfo?, label: String) -> some View {
        let color = Names.color(key)
        return HStack(spacing: 0) {
            ZStack {
                StripedPlate(color: color)
                ArtImage([Names.figure(key)])
                    .shadow(color: Theme.ink, radius: 0, x: 2, y: 2)
                    .padding(10)
            }
            .frame(width: 128)
            .overlay(alignment: .trailing) { Rectangle().fill(Theme.ink).frame(width: Theme.outline) }
            VStack(alignment: .leading, spacing: 0) {
                Text(info?.name ?? label)
                    .font(Theme.display(26))
                    .foregroundStyle(Theme.onPaper)
                    .padding(.horizontal, 14)
                    .frame(maxWidth: .infinity, minHeight: 50, alignment: .leading)
                    .background(color)
                    .overlay(alignment: .bottom) { Rectangle().fill(Theme.ink).frame(height: Theme.outline) }
                VStack(alignment: .leading, spacing: 10) {
                    if let info {
                        Text(info.role).font(Theme.text(14, .heavy)).foregroundStyle(Theme.onPaper)
                        if info.difficulty > 0 {
                            HStack(spacing: 10) {
                                Text("DIFFICULTY").font(Theme.text(12, .heavy)).tracking(1.4).foregroundStyle(Theme.onPaper2)
                                Pips(value: info.difficulty, fill: color, empty: Theme.paper, size: 9)
                            }
                            .accessibilityElement(children: .ignore)
                            .accessibilityLabel("Difficulty \(info.difficulty) of 5")
                        }
                    } else {
                        Text("No codex entry yet").font(Theme.text(14, .bold)).foregroundStyle(Theme.onPaper2)
                    }
                }
                .padding(14)
                .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
                .background(Theme.paper)
            }
        }
        .frame(height: 168)
        .clipShape(RoundedRectangle(cornerRadius: Theme.radius, style: .continuous))
        .inkPanel(Theme.paper, radius: Theme.radius)
        .overlay(alignment: .topLeading) {
            if let info, info.difficulty > 0 {
                Text("\(info.difficulty)")
                    .font(Theme.heading(17)).foregroundStyle(Theme.onPaper)
                    .frame(width: 36, height: 36)
                    .background(Circle().fill(Theme.paper))
                    .overlay(Circle().strokeBorder(Theme.ink, lineWidth: Theme.outline))
                    .offset(x: -8, y: -8)
            }
        }
    }

    private func gauge(_ label: String, _ value: Int) -> some View {
        HStack(spacing: 14) {
            Text(label.uppercased()).font(Theme.text(12, .heavy)).tracking(1.4).foregroundStyle(Theme.text2).frame(width: 110, alignment: .leading)
            Pips(value: value, fill: Names.color(key), size: 11)
            Text("\(value)/5").font(Theme.text(13, .heavy)).foregroundStyle(Theme.text)
        }
        .accessibilityElement(children: .combine)
    }

    private func fold<Body: View>(_ title: String, symbol: String, hint: String, @ViewBuilder body: () -> Body) -> some View {
        let isOpen = openFold == title
        return VStack(alignment: .leading, spacing: 0) {
            Button {
                withAnimation(.spring(response: 0.32, dampingFraction: 0.85)) { openFold = isOpen ? nil : title }
            } label: {
                HStack(spacing: 14) {
                    Image(systemName: symbol)
                        .font(.system(size: 16, weight: .bold))
                        .foregroundStyle(isOpen ? Theme.ink : Theme.onPaper)
                        .frame(width: 42, height: 42)
                        .background(Circle().fill(isOpen ? Names.color(key) : Theme.paper))
                        .overlay(Circle().strokeBorder(Theme.ink, lineWidth: Theme.outline))
                    VStack(alignment: .leading, spacing: 2) {
                        Text(title).font(Theme.heading(19)).foregroundStyle(Theme.text)
                        if !isOpen { Text(hint).font(Theme.text(12, .medium)).foregroundStyle(Theme.text2).lineLimit(1) }
                    }
                    Spacer()
                    Image(systemName: "chevron.down")
                        .font(.system(size: 14, weight: .heavy))
                        .foregroundStyle(isOpen ? Theme.gold : Theme.text2)
                        .rotationEffect(.degrees(isOpen ? 180 : 0))
                }
                .padding(12)
                .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .accessibilityHint(isOpen ? "Folds this away" : hint)
            if isOpen {
                DashedRule().padding(.horizontal, 12)
                body().padding(16).transition(.opacity.combined(with: .move(edge: .top)))
            }
        }
        .inkPanel(radius: Theme.radius)
        .sensoryFeedback(.selection, trigger: isOpen)
    }
}

/// "Your record": win rate, meter, runs, wins, losses.
struct RecordBlock: View {
    let label: String
    let bucket: Report.CharacterBucket?
    let color: Color

    var body: some View {
        VStack(alignment: .leading, spacing: 14) {
            if let bucket, bucket.runs > 0 {
                HStack(alignment: .firstTextBaseline) {
                    Eyebrow(text: "Your record")
                    Spacer()
                    HStack(alignment: .firstTextBaseline, spacing: 1) {
                        Text(Stats.fixed(bucket.winrate * 100)).font(Theme.display(40))
                        Text("%").font(Theme.heading(18))
                    }
                    .foregroundStyle(color)
                }
                Meter(value: bucket.winrate, color: color, height: 11)
                HStack(spacing: 0) {
                    cell("Runs", bucket.runs, Theme.text)
                    cell("Wins", bucket.wins, Theme.win)
                    cell("Losses", bucket.runs - bucket.wins, Theme.loss)
                }
            } else {
                Eyebrow(text: "Your record")
                Text("You haven't climbed as \(label) yet. Your record starts with the first run.")
                    .font(Theme.text(15)).foregroundStyle(Theme.text2)
            }
        }
        .padding(20)
        .background(RoundedRectangle(cornerRadius: Theme.radius, style: .continuous).fill(Theme.pageDeep))
        .overlay(RoundedRectangle(cornerRadius: Theme.radius, style: .continuous).strokeBorder(Theme.ink, lineWidth: Theme.outline))
    }

    private func cell(_ label: String, _ value: Int, _ color: Color) -> some View {
        VStack(alignment: .leading, spacing: 0) {
            Text("\(value)").font(Theme.display(26)).foregroundStyle(color)
            Text(label.uppercased()).font(Theme.text(12, .heavy)).tracking(1.4).foregroundStyle(Theme.text2)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .accessibilityElement(children: .combine)
    }
}

/// Chips that wrap onto as many lines as they need.
struct FlowChips: View {
    let items: [String]
    let color: Color

    var body: some View {
        FlowLayout(spacing: 8) {
            ForEach(items, id: \.self) { item in
                Text(item)
                    .font(Theme.text(14, .heavy))
                    .foregroundStyle(Theme.text)
                    .padding(.horizontal, 14)
                    .frame(height: 34)
                    .background(Capsule().fill(Theme.pageDeep))
                    .overlay(Capsule().strokeBorder(color.opacity(0.8), lineWidth: 1.5))
            }
        }
    }
}

/// Lays children left to right, wrapping to new lines.
struct FlowLayout: Layout {
    var spacing: CGFloat = 8

    func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
        let width = proposal.width ?? .infinity
        var x: CGFloat = 0, y: CGFloat = 0, line: CGFloat = 0, widest: CGFloat = 0
        for view in subviews {
            let size = view.sizeThatFits(.unspecified)
            if x > 0 && x + size.width > width { x = 0; y += line + spacing; line = 0 }
            x += size.width + spacing
            line = max(line, size.height)
            widest = max(widest, x - spacing)
        }
        return CGSize(width: min(widest, width), height: y + line)
    }

    func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
        var x = bounds.minX, y = bounds.minY, line: CGFloat = 0
        for view in subviews {
            let size = view.sizeThatFits(.unspecified)
            if x > bounds.minX && x + size.width > bounds.maxX { x = bounds.minX; y += line + spacing; line = 0 }
            view.place(at: CGPoint(x: x, y: y), proposal: ProposedViewSize(size))
            x += size.width + spacing
            line = max(line, size.height)
        }
    }
}
