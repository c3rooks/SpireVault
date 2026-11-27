import SwiftUI

/// The Characters tab: one banner per climber in the site's order; tapping a
/// banner opens its codex page (views-characters.js charactersHtml).
struct CharactersScreen: View {
    @Environment(AppModel.self) private var app
    @State private var open: CodexTarget?

    var body: some View {
        let report = Report(runs: app.runs.runs)
        TabPage(title: "Characters", subtitle: "Win rate by character.") {
            VStack(spacing: 18) {
                SectionTitle(title: "Your climbers", sub: "")
                ScrollView(.horizontal) {
                    LazyHStack(spacing: 16) {
                        ForEach(rows(report), id: \.key) { row in
                            Button { open = CodexTarget(key: row.key) } label: { CharacterCard(row: row) }
                                .buttonStyle(PressableCard())
                        }
                    }
                    .scrollTargetLayout()
                    .padding(.vertical, 6)
                    .padding(.trailing, 6)
                }
                .scrollTargetBehavior(.viewAligned)
                .scrollIndicators(.hidden)
                .contentMargins(.horizontal, 16, for: .scrollContent)
                .padding(.horizontal, -16)
            }
        }
        .sheet(item: $open) { target in
            CodexSheet(key: target.key, bucket: report.byCharacter.first { $0.key == target.key })
                .presentationDetents([.large])
                .presentationDragIndicator(.visible)
                .presentationBackground(Theme.page)
        }
    }

    /// The roster in its fixed order, unplayed climbers included.
    private func rows(_ report: Report) -> [Report.CharacterBucket] {
        let extra = report.byCharacter.filter { !$0.key.isEmpty && !Names.roster.contains($0.key) }
        return Names.roster.map { key in report.byCharacter.first { $0.key == key } ?? Report.CharacterBucket(key: key, runs: 0, wins: 0) } + extra
    }
}

struct CodexTarget: Identifiable, Hashable {
    let key: String
    var id: String { key }
}

/// A card that sinks a little when pressed.
struct PressableCard: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .scaleEffect(configuration.isPressed ? 0.97 : 1)
            .animation(.spring(response: 0.2, dampingFraction: 0.7), value: configuration.isPressed)
            .sensoryFeedback(.impact(weight: .light), trigger: configuration.isPressed) { _, down in down }
    }
}

/// One climber's banner: the figure on a striped plate in their color, the
/// name plate, their role, win rate, meter and record.
struct CharacterCard: View {
    let row: Report.CharacterBucket

    var body: some View {
        let color = Names.color(row.key)
        let info = CharacterInfo.of(row.key)
        let played = row.runs > 0
        VStack(spacing: 0) {
            ZStack(alignment: .topLeading) {
                StripedPlate(color: color)
                Ellipse().fill(Theme.ink.opacity(0.45)).frame(width: 90, height: 14)
                    .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .bottom)
                    .padding(.bottom, 22)
                ArtImage([Names.figure(row.key)])
                    .shadow(color: Theme.ink, radius: 0, x: 1.5, y: 0)
                    .shadow(color: Theme.ink, radius: 0, x: -1.5, y: 0)
                    .shadow(color: Theme.ink, radius: 0, x: 0, y: -1.5)
                    .shadow(color: Theme.ink, radius: 0, x: 3, y: 3)
                    .padding(.top, 26)
                    .padding(.bottom, 24)
                    .frame(maxWidth: .infinity)
                if let info, info.difficulty > 0 {
                    Pips(value: info.difficulty, fill: Theme.gold, empty: Theme.text3.opacity(0.5), size: 8)
                        .padding(.horizontal, 8)
                        .frame(height: 20)
                        .background(Capsule().fill(Theme.ink.opacity(0.85)))
                        .padding(10)
                        .accessibilityLabel("Difficulty \(info.difficulty) of 5")
                }
                if !played {
                    Text("Unplayed")
                        .font(Theme.text(11, .heavy)).tracking(0.8)
                        .foregroundStyle(Theme.text)
                        .padding(.horizontal, 8).frame(height: 20)
                        .background(Capsule().fill(Theme.ink.opacity(0.85)))
                        .frame(maxWidth: .infinity, alignment: .trailing)
                        .padding(10)
                }
            }
            .frame(height: 168)
            .saturation(played ? 1 : 0.25)
            .clipped()
            .overlay(alignment: .bottom) { Rectangle().fill(Theme.ink).frame(height: Theme.outline) }
            .overlay(alignment: .bottom) {
                Text(Names.character(row.key))
                    .font(Theme.display(22))
                    .foregroundStyle(Theme.onPaper)
                    .padding(.horizontal, 12)
                    .frame(height: 36)
                    .inkPanel(Theme.paper, radius: 8, shadow: 3)
                    .offset(y: 16)
            }
            VStack(spacing: 10) {
                Text((info?.role ?? "").replacingOccurrences(of: " · ", with: " • "))
                    .font(Theme.text(13, .semibold))
                    .foregroundStyle(Theme.text2)
                    .multilineTextAlignment(.center)
                    .lineLimit(2, reservesSpace: true)
                    .padding(.top, 26)
                if played {
                    HStack(alignment: .firstTextBaseline, spacing: 1) {
                        Text(Stats.fixed(row.winrate * 100)).font(Theme.display(30))
                        Text("%").font(Theme.heading(15))
                    }
                    .foregroundStyle(color)
                } else {
                    Text("—").font(Theme.display(30)).foregroundStyle(Theme.text3)
                }
                Meter(value: played ? row.winrate : 0, color: color)
                Group {
                    if played {
                        (Text("\(row.wins)W ").foregroundStyle(Theme.win)
                         + Text("\(row.runs - row.wins)L ").foregroundStyle(Theme.loss)
                         + Text(" \(Stats.plural(row.runs, "run"))").foregroundStyle(Theme.text2))
                    } else {
                        Text("No runs yet").foregroundStyle(Theme.text3)
                    }
                }
                .font(Theme.text(13, .bold))
                DashedRule()
                HStack(spacing: 6) {
                    Text("CODEX").tracking(1.6)
                    Image(systemName: "chevron.right").font(.system(size: 11, weight: .heavy))
                }
                .font(Theme.text(13, .heavy))
                .foregroundStyle(Theme.text2)
                .padding(.bottom, 4)
            }
            .padding(.horizontal, 14)
            .padding(.bottom, 12)
        }
        .frame(width: 168)
        .background(Theme.surface1)
        .clipShape(RoundedRectangle(cornerRadius: Theme.radiusLarge, style: .continuous))
        .inkPanel(radius: Theme.radiusLarge)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(played
            ? "\(Names.character(row.key)): \(Stats.fixed(row.winrate * 100)) percent win rate, \(Stats.plural(row.wins, "win")) and \(row.runs - row.wins == 1 ? "1 loss" : "\(row.runs - row.wins) losses") over \(Stats.plural(row.runs, "run")). Open the codex page."
            : "\(Names.character(row.key)): no runs yet. Open the codex page.")
    }
}

/// The climber's color in diagonal stripes, as behind the site's banners.
struct StripedPlate: View {
    let color: Color

    var body: some View {
        Canvas { context, size in
            context.fill(Path(CGRect(origin: .zero, size: size)), with: .color(color.opacity(0.78)))
            var x: CGFloat = -size.height
            while x < size.width {
                var stripe = Path()
                stripe.move(to: CGPoint(x: x, y: size.height))
                stripe.addLine(to: CGPoint(x: x + size.height, y: 0))
                stripe.addLine(to: CGPoint(x: x + size.height + 12, y: 0))
                stripe.addLine(to: CGPoint(x: x + 12, y: size.height))
                stripe.closeSubpath()
                context.fill(stripe, with: .color(Theme.ink.opacity(0.12)))
                x += 26
            }
            context.fill(Path(CGRect(origin: .zero, size: size)), with: .linearGradient(
                Gradient(colors: [.clear, Theme.ink.opacity(0.28)]), startPoint: CGPoint(x: 0, y: 0), endPoint: CGPoint(x: 0, y: size.height)))
        }
        .accessibilityHidden(true)
    }
}

/// Five diamonds, `value` of them filled.
struct Pips: View {
    let value: Int
    let fill: Color
    var empty: Color = Theme.ink
    var size: CGFloat = 10

    var body: some View {
        HStack(spacing: size * 0.45) {
            ForEach(0..<5, id: \.self) { index in
                Rectangle()
                    .fill(index < value ? fill : empty)
                    .frame(width: size, height: size)
                    .overlay(Rectangle().strokeBorder(Theme.ink.opacity(0.6), lineWidth: 1))
                    .rotationEffect(.degrees(45))
            }
        }
    }
}

/// A win-rate meter with a tick at 50%.
struct Meter: View {
    let value: Double
    let color: Color
    var height: CGFloat = 9

    var body: some View {
        GeometryReader { geo in
            ZStack(alignment: .leading) {
                Capsule().fill(Theme.ink)
                Capsule().fill(color).frame(width: max(0, geo.size.width * CGFloat(min(1, max(0, value)))))
                Rectangle().fill(Theme.text2.opacity(0.8)).frame(width: 2).offset(x: geo.size.width / 2 - 1)
            }
        }
        .frame(height: height)
        .accessibilityHidden(true)
    }
}
