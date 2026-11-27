import SwiftUI

/// The last ten climbs as painted standing torches, oldest on the left: a won
/// climb burns, a lost one stands cold with a thread of smoke
/// (Web/lib/ui/stage.js torchesHtml, components/stage.css on phones).
struct TorchRow: View {
    let torches: [OverviewModel.Torch]

    /// Phone sizes from stage.css: a 15pt step, posts 1.75 steps tall.
    static let step: CGFloat = 15
    static let postHeight: CGFloat = step * 1.75
    /// The post art is 41×176; the flame sits 14% down from its top.
    static let postAspect: CGFloat = 41.0 / 176.0
    static let flameBase: CGFloat = 0.14
    /// The flame art is 65×112, drawn at 42% of the post's height.
    static let flameHeight: CGFloat = postHeight * 0.42
    static let inset: CGFloat = (step - postHeight * postAspect) / 2

    static let postArt = AppConfig.assetOrigin.appendingPathComponent("assets/stage/props/torch-v2.webp")
    static let flameArt = AppConfig.assetOrigin.appendingPathComponent("assets/stage/props/flame-v1.webp")

    var body: some View {
        HStack(alignment: .bottom, spacing: 0) {
            ForEach(Array(torches.enumerated()), id: \.offset) { index, torch in
                Torch(won: torch.won, index: index)
                    .frame(width: Self.step, height: Self.postHeight * 1.5, alignment: .bottom)
            }
        }
    }
}

private struct Torch: View {
    let won: Bool
    let index: Int

    var body: some View {
        ZStack(alignment: .bottom) {
            if won {
                Glow(index: index)
                    .frame(width: TorchRow.postHeight * 0.95, height: TorchRow.postHeight * 0.8)
                    .offset(y: -(TorchRow.postHeight * (1 - TorchRow.flameBase) - TorchRow.postHeight * 0.12))
            }
            ArtImage([TorchRow.postArt])
                .frame(height: TorchRow.postHeight)
                .shadow(color: .black.opacity(0.5), radius: 1.5, x: 0, y: 2)
            if won {
                Flame(index: index)
                    .frame(height: TorchRow.flameHeight)
                    .offset(y: -TorchRow.postHeight * (1 - TorchRow.flameBase))
            } else {
                Smoke(index: index)
                    .frame(width: TorchRow.step * 0.9, height: TorchRow.postHeight * 0.4)
                    .offset(y: -TorchRow.postHeight * 0.9)
            }
        }
        .frame(width: TorchRow.step)
    }
}

/// The painted flame, flickering from its base.
private struct Flame: View {
    let index: Int
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    var body: some View {
        TimelineView(.animation(paused: reduceMotion)) { context in
            let t = context.date.timeIntervalSinceReferenceDate + Double(index) * 0.21
            let phase = (t.truncatingRemainder(dividingBy: 1.5)) / 1.5
            let wave = sin(phase * 2 * .pi)
            ArtImage([TorchRow.flameArt])
                .scaleEffect(x: 1 - wave * 0.05, y: 1 + wave * 0.09, anchor: .bottom)
                .rotationEffect(.degrees(wave * 3), anchor: .bottom)
        }
    }
}

/// Warm light around a burning head.
private struct Glow: View {
    let index: Int
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    var body: some View {
        TimelineView(.animation(paused: reduceMotion)) { context in
            let t = context.date.timeIntervalSinceReferenceDate + Double(index) * 0.21
            let pulse = 0.82 + 0.18 * sin(t / 1.5 * 2 * .pi)
            Ellipse()
                .fill(RadialGradient(
                    colors: [Color(red: 1, green: 0.745, blue: 0.345).opacity(0.55), Color(red: 1, green: 0.55, blue: 0.2).opacity(0.18), .clear],
                    center: .center, startRadius: 0, endRadius: TorchRow.postHeight * 0.45
                ))
                .opacity(pulse)
        }
        .allowsHitTesting(false)
    }
}

/// Three soft wisps curling up off a cold head, one after another.
private struct Smoke: View {
    let index: Int
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    private static let cycle = 3.6

    var body: some View {
        TimelineView(.animation(paused: reduceMotion)) { context in
            let base = context.date.timeIntervalSinceReferenceDate + Double(index) * 0.37
            GeometryReader { geo in
                ForEach(0..<3, id: \.self) { puff in
                    let progress = reduceMotion && puff == 0 ? 0.35
                        : ((base + Double(puff) * 1.2).truncatingRemainder(dividingBy: Self.cycle)) / Self.cycle
                    let opacity = progress < 0.2 ? progress / 0.2 * 0.75 : 0.75 * (1 - (progress - 0.2) / 0.8)
                    let width = geo.size.width * 0.34
                    Ellipse()
                        .fill(RadialGradient(
                            colors: [Color(red: 0.78, green: 0.76, blue: 0.86).opacity(0.38), .clear],
                            center: .center, startRadius: 0, endRadius: width
                        ))
                        .frame(width: width, height: width * 2)
                        .scaleEffect(x: 0.55 + progress * 1.05, y: 0.55 + progress * 0.75, anchor: .bottom)
                        .offset(x: (geo.size.width - width) / 2 + width * 0.3 * progress, y: geo.size.height - width * 2 - width * 2 * 0.85 * progress)
                        .opacity(reduceMotion && puff != 0 ? 0 : opacity)
                }
            }
        }
        .allowsHitTesting(false)
    }
}

/// "LAST 10 RUNS 🔥 2 WON" under the torches, the count led by the same flame.
struct TorchCaption: View {
    let torches: [OverviewModel.Torch]

    var body: some View {
        let wins = torches.filter(\.won).count
        let lead = torches.count == 1 ? "Last run" : "Last \(torches.count) runs"
        let result = torches.count == 1 ? (wins == 1 ? "won" : "lost") : "\(wins) won"
        HStack(alignment: .center, spacing: 6) {
            Text(lead.uppercased()).foregroundStyle(Theme.text2)
            HStack(spacing: 2) {
                if wins > 0 {
                    ArtImage([TorchRow.flameArt])
                        .frame(width: 9, height: 15)
                        .shadow(color: Color(hex: 0xFFB347).opacity(0.75), radius: 3)
                        .offset(y: -1)
                }
                Text(result.uppercased()).foregroundStyle(Theme.win)
            }
        }
        .font(Theme.text(11, .heavy))
        .tracking(1.1)
        .lineLimit(1)
        .fixedSize()
    }
}

/// The ground the duel stands on: a ragged ledge in the page color, its top
/// edge inked (stage.css .v-stage-ledge).
struct Ledge: View {
    static let height: CGFloat = 28

    var body: some View {
        GeometryReader { geo in
            let w = geo.size.width * 1.08, h = geo.size.height
            let x0 = -geo.size.width * 0.04
            let points: [(CGFloat, CGFloat)] = [(0, 12), (80, 8), (190, 13), (300, 6), (430, 12), (560, 7), (690, 13), (820, 6), (950, 12), (1080, 7), (1200, 11)]
            let mapped = points.map { CGPoint(x: x0 + $0.0 / 1200 * w, y: $0.1 / 44 * h) }
            ZStack {
                Path { path in
                    path.move(to: CGPoint(x: x0, y: h))
                    mapped.forEach { path.addLine(to: $0) }
                    path.addLine(to: CGPoint(x: x0 + w, y: h))
                    path.closeSubpath()
                }
                .fill(Theme.page)
                Path { path in path.addLines(mapped) }
                    .stroke(Theme.ink, style: StrokeStyle(lineWidth: 2.5, lineJoin: .round))
            }
        }
        .frame(height: Self.height + 10)
        .accessibilityHidden(true)
    }
}
