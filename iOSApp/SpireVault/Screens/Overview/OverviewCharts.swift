import Charts
import SwiftUI

/// Rolling win rate across every climb, with the lifetime average dashed.
struct TrendCard: View {
    let trend: OverviewModel.Trend?

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            Text("Win-rate trend").font(Theme.heading(22)).foregroundStyle(Theme.text)
            if let trend {
                Text("Trailing \(trend.window)-run win rate. Dashed line is your lifetime average.")
                    .font(Theme.text(13)).foregroundStyle(Theme.text3)
                chart(trend).frame(height: 190)
            } else {
                Text("Play at least 5 runs to see your rolling win rate over time.")
                    .font(Theme.text(14)).foregroundStyle(Theme.text2)
            }
        }
        .padding(18)
        .frame(maxWidth: .infinity, alignment: .leading)
        .inkPanel()
    }

    private func chart(_ trend: OverviewModel.Trend) -> some View {
        let points = trend.values.enumerated().map { (run: $0.offset + 1, value: $0.element) }
        return Chart {
            ForEach(points, id: \.run) { point in
                AreaMark(x: .value("Run", point.run), y: .value("Win rate", point.value))
                    .foregroundStyle(LinearGradient(colors: [Color(hex: 0xC98A3A).opacity(0.42), Color(hex: 0xC98A3A).opacity(0.04)], startPoint: .top, endPoint: .bottom))
                LineMark(x: .value("Run", point.run), y: .value("Win rate", point.value))
                    .foregroundStyle(Theme.gold)
                    .lineStyle(StrokeStyle(lineWidth: 2, lineCap: .round, lineJoin: .round))
            }
            RuleMark(y: .value("Lifetime", trend.lifetime))
                .foregroundStyle(Theme.text2)
                .lineStyle(StrokeStyle(lineWidth: 1.5, dash: [5, 4]))
                .annotation(position: trend.lifetime > 0.85 ? .bottom : .top, alignment: .trailing) {
                    Text("avg \(Stats.jsRound(trend.lifetime * 100))%")
                        .font(Theme.text(12, .heavy))
                        .foregroundStyle(Theme.text)
                        .padding(.horizontal, 10).padding(.vertical, 4)
                        .background(Capsule().fill(Theme.pageDeep))
                        .overlay(Capsule().strokeBorder(Theme.line, lineWidth: 1.5))
                }
            if let last = points.last {
                PointMark(x: .value("Run", last.run), y: .value("Win rate", last.value))
                    .foregroundStyle(Theme.gold)
                    .symbolSize(60)
            }
        }
        .chartYScale(domain: 0...1)
        .chartXScale(domain: 1...max(2, points.count))
        .chartYAxis {
            AxisMarks(position: .leading, values: [0, 0.5, 1]) { value in
                AxisGridLine().foregroundStyle(Theme.line)
                AxisValueLabel { Text("\(Int((value.as(Double.self) ?? 0) * 100))%").font(Theme.text(12, .semibold)).foregroundStyle(Theme.text2) }
            }
        }
        .chartXAxis {
            AxisMarks(values: [1, points.count]) { value in
                let run = value.as(Int.self) ?? 0
                AxisValueLabel(anchor: run == 1 ? .topLeading : .topTrailing) {
                    Text("Run \(run)").font(Theme.text(12, .heavy)).foregroundStyle(Theme.text2)
                }
            }
        }
        .accessibilityLabel("Rolling win rate across \(points.count) runs. Now \(Stats.jsRound((points.last?.value ?? 0) * 100))%, lifetime average \(Stats.jsRound(trend.lifetime * 100))%.")
    }
}

/// Where climbs end: victories rise above the line, defeats fall below,
/// each on its own scale (charts.js floorChartHtml).
struct FloorsCard: View {
    let bins: [OverviewModel.FloorBin]?

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            Text("Where climbs end").font(Theme.heading(22)).foregroundStyle(Theme.text)
            if let bins, bins.reduce(0, { $0 + $1.wins + $1.losses }) >= 5 {
                HStack(spacing: 8) {
                    legend("Victories rise", Theme.win)
                    legend("Defeats fall", Theme.loss)
                }
                Text("By the floor a run ended on. Each direction has its own scale.")
                    .font(Theme.text(13)).foregroundStyle(Theme.text3)
                chart(bins).frame(height: 190)
            } else {
                Text("Play at least 5 runs to see where your climbs end.")
                    .font(Theme.text(14)).foregroundStyle(Theme.text2)
            }
        }
        .padding(18)
        .frame(maxWidth: .infinity, alignment: .leading)
        .inkPanel()
    }

    private func legend(_ text: String, _ color: Color) -> some View {
        HStack(spacing: 7) {
            RoundedRectangle(cornerRadius: 2).fill(color).frame(width: 10, height: 10)
            Text(text).font(Theme.text(13, .semibold)).foregroundStyle(Theme.text)
        }
        .padding(.horizontal, 12)
        .frame(height: 30)
        .background(Capsule().fill(Theme.pageDeep))
    }

    private static let winShare = 0.36

    private func chart(_ bins: [OverviewModel.FloorBin]) -> some View {
        let maxWins = bins.map(\.wins).max() ?? 0
        let maxLosses = bins.map(\.losses).max() ?? 0
        let up = maxWins == 0 ? 0 : (maxLosses == 0 ? 1 : Self.winShare)
        let down = 1 - up
        let step = max(1, Int((Double(bins.count) / 5).rounded(.up)))
        let labelled = bins.indices.filter { $0 % step == 0 || $0 == bins.count - 1 }.map { bins[$0].label }
        return Chart {
            ForEach(bins) { bin in
                if bin.wins > 0 && maxWins > 0 {
                    BarMark(x: .value("Floor", bin.label), y: .value("Won", Double(bin.wins) / Double(maxWins) * up), width: .ratio(0.7))
                        .foregroundStyle(Theme.win)
                }
                if bin.losses > 0 && maxLosses > 0 {
                    BarMark(x: .value("Floor", bin.label), y: .value("Lost", -Double(bin.losses) / Double(maxLosses) * down), width: .ratio(0.7))
                        .foregroundStyle(Theme.loss)
                }
            }
            RuleMark(y: .value("Baseline", 0)).foregroundStyle(Theme.text3).lineStyle(StrokeStyle(lineWidth: 1))
        }
        .chartYScale(domain: -down...max(up, 0.0001))
        .chartYAxis {
            AxisMarks(position: .leading, values: [up, 0, -down]) { value in
                AxisValueLabel {
                    let v = value.as(Double.self) ?? 0
                    if v > 0 { Text("\(maxWins)").foregroundStyle(Theme.win) }
                    else if v < 0 { Text("\(maxLosses)").foregroundStyle(Theme.loss) }
                    else { Text("0").foregroundStyle(Theme.text3) }
                }
                .font(Theme.text(11, .bold))
            }
        }
        .chartXAxis {
            AxisMarks(values: labelled) { value in
                AxisValueLabel(collisionResolution: .disabled) {
                    Text(value.as(String.self) ?? "").font(Theme.text(11)).foregroundStyle(Theme.text3).fixedSize()
                }
            }
        }
        .accessibilityLabel("Floor where each run ended. Victories are drawn above the line, defeats below, each on its own scale.")
    }
}
