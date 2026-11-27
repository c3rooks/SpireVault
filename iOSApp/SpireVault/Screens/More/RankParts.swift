import SwiftUI

extension Tone {
    var color: Color {
        switch self {
        case .proven: return Theme.win
        case .above: return Theme.gold
        case .below: return Theme.text2
        }
    }

    var label: String {
        switch self {
        case .proven: return "Proven above your average"
        case .above: return "Above your average"
        case .below: return "At or below your average"
        }
    }
}

/// "Your average: 7.6%" and what each bar color means (tone-legend.js).
struct ToneLegend: View {
    let baselinePct: Double
    let lowSampleLabel: String

    var body: some View {
        FlowLayout(spacing: 8) {
            (Text("Your average: ").foregroundStyle(Theme.text2) + Text("\(Stats.fixed(baselinePct))%").foregroundStyle(Theme.text).bold())
                .font(Theme.text(13, .semibold))
                .frame(height: 32)
            ForEach([Tone.proven, .above, .below], id: \.label) { tone in
                chip(tone.label) { Capsule().fill(tone.color).frame(width: 22, height: 8) }
            }
            chip(lowSampleLabel) { Hatched(color: Theme.text2).frame(width: 22, height: 8).clipShape(Capsule()) }
        }
        .accessibilityElement(children: .combine)
        .accessibilityLabel("How to read the colors. Your average \(Stats.fixed(baselinePct)) percent.")
    }

    private func chip<Mark: View>(_ text: String, @ViewBuilder mark: () -> Mark) -> some View {
        HStack(spacing: 8) {
            mark()
            Text(text).font(Theme.text(13, .semibold)).foregroundStyle(Theme.text)
        }
        .padding(.horizontal, 12).frame(height: 32)
        .background(Capsule().fill(Theme.pageDeep))
    }
}

/// Diagonal stripes, for small-sample bars.
struct Hatched: View {
    let color: Color

    var body: some View {
        Canvas { context, size in
            var x: CGFloat = -size.height
            while x < size.width {
                var stripe = Path()
                stripe.move(to: CGPoint(x: x, y: size.height))
                stripe.addLine(to: CGPoint(x: x + size.height, y: 0))
                stripe.addLine(to: CGPoint(x: x + size.height + 3, y: 0))
                stripe.addLine(to: CGPoint(x: x + 3, y: size.height))
                stripe.closeSubpath()
                context.fill(stripe, with: .color(color))
                x += 6
            }
        }
    }
}

/// A bar on a dark track, hatched when the sample is small.
struct RankBar: View {
    let value: Double
    let color: Color
    var hatched = false
    var height: CGFloat = 7

    var body: some View {
        GeometryReader { geo in
            ZStack(alignment: .leading) {
                Capsule().fill(Theme.ink)
                Group {
                    if hatched { Hatched(color: color) } else { color }
                }
                .frame(width: max(0, geo.size.width * CGFloat(min(1, max(0, value)))))
                .clipShape(Capsule())
            }
        }
        .frame(height: height)
        .accessibilityHidden(true)
    }
}

/// The top three on paper plinths, second-first-third (views-cards.js podium).
struct Podium<Item: Identifiable, Art: View, Stats: View>: View {
    let items: [Item]
    let name: (Item) -> String
    @ViewBuilder let art: (Item, Bool) -> Art
    @ViewBuilder let stats: (Item) -> Stats

    var body: some View {
        let ranked = Array(items.prefix(3).enumerated())
        let order = ranked.count == 3 ? [ranked[1], ranked[0], ranked[2]] : ranked
        HStack(alignment: .bottom, spacing: 10) {
            ForEach(order, id: \.element.id) { rank, item in
                VStack(spacing: 0) {
                    art(item, rank == 0)
                        .padding(.bottom, -14)
                        .zIndex(1)
                    VStack(spacing: 8) {
                        Text(name(item)).font(Theme.heading(15)).foregroundStyle(Theme.onPaper)
                            .multilineTextAlignment(.center).lineLimit(2).minimumScaleFactor(0.8)
                            .padding(.top, 18)
                        stats(item)
                    }
                    .padding(.horizontal, 8).padding(.bottom, 12)
                    .frame(maxWidth: .infinity, minHeight: rank == 0 ? 190 : 170, alignment: .top)
                    .inkPanel(Theme.paper, radius: Theme.radius)
                    .overlay(alignment: .topLeading) {
                        Text(["1st", "2nd", "3rd"][rank])
                            .font(Theme.heading(13)).foregroundStyle(Theme.onPaper)
                            .frame(width: 40, height: 40)
                            .background(Circle().fill(rank == 0 ? Theme.gold : Theme.paper))
                            .overlay(Circle().strokeBorder(Theme.ink, lineWidth: Theme.outline))
                            .offset(x: -8, y: -16)
                    }
                }
                .frame(maxWidth: .infinity)
            }
        }
    }
}

/// "LOW SAMPLE", stamped.
struct LowSampleStamp: View {
    var body: some View {
        Text("LOW SAMPLE").font(Theme.text(11, .heavy)).tracking(1).foregroundStyle(Theme.onPaper)
            .padding(.horizontal, 8).frame(height: 22)
            .overlay(RoundedRectangle(cornerRadius: 5).strokeBorder(Theme.onPaper, style: StrokeStyle(lineWidth: 1.5, dash: [3, 2])))
            .rotationEffect(.degrees(-2))
    }
}

/// A small pill naming the card's class, in that class's color.
struct ClassChip: View {
    let key: String

    var body: some View {
        let color = Names.roster.contains(key) ? Names.color(key) : Theme.text2
        HStack(spacing: 5) {
            Circle().fill(color).frame(width: 6, height: 6)
            Text(key.uppercased()).font(Theme.text(11, .heavy)).tracking(0.8)
        }
        .foregroundStyle(color)
        .padding(.horizontal, 8).frame(height: 22)
        .background(Capsule().fill(color.opacity(0.14)))
        .overlay(Capsule().strokeBorder(color.opacity(0.7), lineWidth: 1.5))
    }
}
