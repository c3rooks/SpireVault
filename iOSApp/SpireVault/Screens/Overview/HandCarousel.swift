import SwiftUI

/// "Your hand": six paper cards in a row you swipe through (views.js hand,
/// laid flat on phones the way the site does).
struct HandCarousel: View {
    let cards: [HandCard]

    var body: some View {
        VStack(spacing: 16) {
            CenteredTitle(title: "Your hand")
            ScrollView(.horizontal) {
                LazyHStack(alignment: .top, spacing: 12) {
                    ForEach(cards) { HandCardView(card: $0) }
                }
                .scrollTargetLayout()
                .padding(.top, 12)
                .padding(.bottom, 8)
            }
            .scrollTargetBehavior(.viewAligned)
            .scrollIndicators(.hidden)
            .contentMargins(.horizontal, 16, for: .scrollContent)
            .padding(.horizontal, -16)
        }
    }
}

struct HandCardView: View {
    let card: HandCard

    static let width: CGFloat = 138

    var body: some View {
        VStack(spacing: 0) {
            Text(card.title.uppercased())
                .font(Theme.text(12.5, .heavy))
                .tracking(0.4)
                .foregroundStyle(Theme.onPaper)
                .lineLimit(1)
                .minimumScaleFactor(0.8)
                .frame(maxWidth: .infinity)
                .padding(.leading, 20)
                .padding(.trailing, 6)
                .frame(height: 34)
                .background(card.tone.color)
                .overlay(alignment: .bottom) { Rectangle().fill(Theme.ink).frame(height: Theme.outline) }

            VStack(spacing: 8) {
                well
                Text(rich: card.rules)
                    .font(Theme.text(12.5, .medium))
                    .foregroundStyle(Theme.onPaper2)
                    .multilineTextAlignment(.center)
                    .lineLimit(3)
                    .fixedSize(horizontal: false, vertical: true)
                    .frame(minHeight: 34, alignment: .top)
            }
            .padding(.horizontal, 10)
            .padding(.top, 10)
            .padding(.bottom, 12)
        }
        .frame(width: Self.width)
        .background(Theme.paper)
        .clipShape(RoundedRectangle(cornerRadius: Theme.radius, style: .continuous))
        .inkPanel(Theme.paper, radius: Theme.radius)
        .overlay(alignment: .topLeading) { orb.offset(x: -7, y: -9) }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("\(card.title): \(card.value)\(card.unit.map { " \($0)" } ?? ""). \(card.rules.replacingOccurrences(of: "**", with: ""))")
    }

    private var orb: some View {
        Image(systemName: card.symbol)
            .font(.system(size: 13, weight: .black))
            .foregroundStyle(Theme.paper)
            .frame(width: 30, height: 30)
            .background(Circle().fill(Theme.ink))
            .overlay(Circle().strokeBorder(Theme.paper, lineWidth: 2))
    }

    private var well: some View {
        VStack(spacing: 4) {
            HStack(alignment: .firstTextBaseline, spacing: 2) {
                if let trend = card.trend {
                    Image(systemName: trend == .up ? "arrowtriangle.up.fill" : "arrowtriangle.down.fill")
                        .font(.system(size: 11, weight: .black))
                        .foregroundStyle(trend == .up ? Color(hex: 0x1F9D55) : Color(hex: 0xD93A4A))
                        .alignmentGuide(.firstTextBaseline) { $0[.bottom] + 12 }
                        .padding(.trailing, 2)
                }
                Text(card.value)
                    .font(Theme.display(card.value.count > 4 ? 30 : 38))
                    .foregroundStyle(Theme.onPaper)
                    .lineLimit(1)
                    .minimumScaleFactor(0.6)
                if let unit = card.unit {
                    Text(unit).font(Theme.heading(card.unit == "%" ? 17 : 15)).foregroundStyle(Theme.onPaper)
                }
            }
            if card.spark.count >= 2 {
                Sparkline(values: card.spark).frame(width: 74, height: 18)
            }
        }
        .frame(maxWidth: .infinity, minHeight: 82)
        .background(
            RoundedRectangle(cornerRadius: Theme.radiusSmall, style: .continuous)
                .fill(card.tone.color.opacity(0.34))
                .background(RoundedRectangle(cornerRadius: Theme.radiusSmall, style: .continuous).fill(Theme.paper))
        )
        .overlay(
            RoundedRectangle(cornerRadius: Theme.radiusSmall, style: .continuous)
                .strokeBorder(Theme.ink, lineWidth: Theme.outline)
        )
    }
}

/// The recent-form line: cumulative win rate over the last climbs.
struct Sparkline: View {
    let values: [Double]

    var body: some View {
        Canvas { context, size in
            guard values.count >= 2 else { return }
            let pad: CGFloat = 3
            let points = values.enumerated().map { index, value in
                CGPoint(
                    x: pad + CGFloat(index) / CGFloat(values.count - 1) * (size.width - 2 * pad),
                    y: pad + (1 - CGFloat(min(1, max(0, value)))) * (size.height - 2 * pad)
                )
            }
            var line = Path()
            line.addLines(points)
            context.stroke(line, with: .color(Theme.onPaper), style: StrokeStyle(lineWidth: 1.8, lineCap: .round, lineJoin: .round))
            if let last = points.last {
                let dot = Path(ellipseIn: CGRect(x: last.x - 2.6, y: last.y - 2.6, width: 5.2, height: 5.2))
                context.fill(dot, with: .color(Theme.paper))
                context.stroke(dot, with: .color(Theme.onPaper), lineWidth: 1.5)
            }
        }
        .accessibilityHidden(true)
    }
}

/// A centered section title between two dashed rules ("- - - Your hand - - -").
struct CenteredTitle: View {
    let title: String

    var body: some View {
        HStack(spacing: 14) {
            DashedRule()
            Text(title).font(Theme.heading(26)).inkTitle().fixedSize()
            DashedRule()
        }
        .accessibilityElement(children: .combine)
        .accessibilityAddTraits(.isHeader)
    }
}

struct DashedRule: View {
    var color: Color = Theme.line

    var body: some View {
        GeometryReader { geo in
            Path { path in
                path.move(to: CGPoint(x: 0, y: 1))
                path.addLine(to: CGPoint(x: geo.size.width, y: 1))
            }
            .stroke(color, style: StrokeStyle(lineWidth: 2, dash: [6, 5]))
        }
        .frame(height: 2)
        .frame(maxWidth: .infinity)
        .accessibilityHidden(true)
    }
}
