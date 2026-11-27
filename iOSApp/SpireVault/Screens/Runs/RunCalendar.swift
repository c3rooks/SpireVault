import SwiftUI

/// "Go by date": quick picks, then a month of days with a dot where you
/// climbed; tap a day, or two days for a range (runs-calendar.js).
struct RunCalendar: View {
    let runs: [Run]
    let filter: RunFilter
    @Binding var range: DayRange?

    @Environment(\.dismiss) private var dismiss
    @State private var month = Calendar.current.date(from: Calendar.current.dateComponents([.year, .month], from: Date())) ?? Date()
    @State private var pending: Date?

    private let cal = Calendar.current

    var body: some View {
        let others = RunsLogic.apply(runs, filter: filter, range: nil, ignoreDate: true)
        let byDay = Dictionary(grouping: others, by: RunsLogic.day)
        ScrollView {
            VStack(alignment: .leading, spacing: 18) {
                HStack {
                    Text("Go by date").font(Theme.display(30)).inkTitle()
                    Spacer()
                    Button { dismiss() } label: {
                        Image(systemName: "xmark").font(.system(size: 16, weight: .heavy)).foregroundStyle(Theme.text).frame(width: 44, height: 44)
                    }
                    .buttonStyle(InkSquareStyle())
                    .accessibilityLabel("Close the calendar")
                }
                HStack(spacing: 8) {
                    ForEach(DayRange.presetLabels, id: \.0) { id, label in
                        let preset = DayRange.preset(id)
                        let count = preset.map { r in others.filter { r.contains(RunsLogic.day($0)) }.count } ?? 0
                        Button {
                            range = preset
                            dismiss()
                        } label: {
                            HStack(spacing: 6) {
                                Text(label).font(Theme.text(14, .heavy))
                                Text("\(count)").font(Theme.text(12, .heavy)).padding(.horizontal, 6).frame(height: 18).background(Capsule().fill(Theme.ink.opacity(0.35)))
                            }
                            .foregroundStyle(range?.preset == id ? Theme.onPaper : Theme.text)
                            .padding(.horizontal, 12).frame(height: 40)
                            .background(Capsule().fill(range?.preset == id ? Theme.gold : Theme.surface2))
                        }
                        .buttonStyle(.plain)
                        .disabled(count == 0)
                        .opacity(count == 0 ? 0.45 : 1)
                    }
                }
                monthHeader(others)
                grid(byDay)
                HStack(spacing: 16) {
                    legend(Theme.text2, "Climbed")
                    legend(Theme.win, "Won a run")
                }
                status(others)
                HStack(spacing: 10) {
                    Button("Clear") { range = nil; pending = nil }
                        .font(Theme.text(15, .heavy)).foregroundStyle(Theme.text)
                        .frame(maxWidth: .infinity, minHeight: 46)
                        .buttonStyle(InkSquareStyle(fill: Theme.surface2))
                        .disabled(range == nil)
                    Button("Done") { dismiss() }
                        .font(Theme.text(15, .heavy)).foregroundStyle(Theme.ink)
                        .frame(maxWidth: .infinity, minHeight: 46)
                        .buttonStyle(InkSquareStyle(fill: Theme.paper))
                }
            }
            .padding(20)
        }
        .background(Theme.page)
        .onAppear { if let from = range?.from { month = cal.date(from: cal.dateComponents([.year, .month], from: from)) ?? month } }
    }

    private func monthHeader(_ runs: [Run]) -> some View {
        let first = runs.map(RunsLogic.day).min() ?? Date()
        let firstMonth = cal.date(from: cal.dateComponents([.year, .month], from: min(first, Date()))) ?? month
        let thisMonth = cal.date(from: cal.dateComponents([.year, .month], from: Date())) ?? month
        let inMonth = runs.filter { cal.isDate(RunsLogic.day($0), equalTo: month, toGranularity: .month) }.count
        return HStack {
            Button { month = cal.date(byAdding: .month, value: -1, to: month) ?? month } label: {
                Image(systemName: "chevron.left").font(.system(size: 15, weight: .heavy)).frame(width: 40, height: 40)
            }
            .disabled(month <= firstMonth)
            .accessibilityLabel("Previous month")
            Spacer()
            VStack(spacing: 2) {
                Text(month.formatted(.dateTime.month(.wide).year())).font(Theme.heading(20)).foregroundStyle(Theme.text)
                Text(inMonth == 0 ? "No climbs" : Stats.plural(inMonth, "climb")).font(Theme.text(13)).foregroundStyle(Theme.text2)
            }
            Spacer()
            Button { month = cal.date(byAdding: .month, value: 1, to: month) ?? month } label: {
                Image(systemName: "chevron.right").font(.system(size: 15, weight: .heavy)).frame(width: 40, height: 40)
            }
            .disabled(month >= thisMonth)
            .accessibilityLabel("Next month")
        }
        .foregroundStyle(Theme.text)
    }

    private func grid(_ byDay: [Date: [Run]]) -> some View {
        let weekdays = cal.veryShortStandaloneWeekdaySymbols
        let shift = cal.firstWeekday - 1
        let ordered = Array(weekdays[shift...] + weekdays[..<shift])
        let lead = (cal.component(.weekday, from: month) - cal.firstWeekday + 7) % 7
        let days = cal.range(of: .day, in: .month, for: month)?.count ?? 30
        let today = cal.startOfDay(for: Date())
        return LazyVGrid(columns: Array(repeating: GridItem(.flexible(), spacing: 4), count: 7), spacing: 6) {
            ForEach(Array(ordered.enumerated()), id: \.offset) { _, symbol in
                Text(symbol).font(Theme.text(12, .heavy)).foregroundStyle(Theme.text3)
            }
            ForEach(0..<(lead + days), id: \.self) { cell in
                if cell < lead {
                    Color.clear.frame(height: 44)
                } else {
                    let day = cal.date(byAdding: .day, value: cell - lead, to: month) ?? month
                    let climbs = byDay[day] ?? []
                    let picked = range?.contains(day) == true
                    let future = day > today
                    Button { pick(day) } label: {
                        VStack(spacing: 3) {
                            Text("\(cal.component(.day, from: day))")
                                .font(Theme.text(15, picked || cal.isDateInToday(day) ? .heavy : .medium))
                                .foregroundStyle(picked ? Theme.onPaper : future ? Theme.text3.opacity(0.5) : Theme.text)
                            Circle().fill(climbs.contains(where: \.won) ? Theme.win : Theme.text2)
                                .frame(width: 5, height: 5).opacity(climbs.isEmpty ? 0 : 1)
                        }
                        .frame(maxWidth: .infinity, minHeight: 44)
                        .background(RoundedRectangle(cornerRadius: 10, style: .continuous).fill(picked ? Theme.gold : .clear))
                        .overlay(RoundedRectangle(cornerRadius: 10, style: .continuous).strokeBorder(cal.isDateInToday(day) ? Theme.gold : .clear, lineWidth: 1.5))
                    }
                    .buttonStyle(.plain)
                    .disabled(future)
                    .accessibilityLabel("\(day.formatted(date: .complete, time: .omitted))\(cal.isDateInToday(day) ? ", today" : ""), \(climbs.isEmpty ? "no climbs" : Stats.plural(climbs.count, "climb"))\(climbs.contains(where: \.won) ? ", \(Stats.plural(climbs.filter(\.won).count, "win"))" : "")")
                }
            }
        }
        .sensoryFeedback(.selection, trigger: range)
    }

    private func pick(_ day: Date) {
        if let start = pending, start != day {
            range = DayRange(from: min(start, day), to: max(start, day), preset: nil)
            pending = nil
        } else if pending == day {
            range = DayRange(from: day, to: day, preset: nil)
            pending = nil
        } else {
            range = DayRange(from: day, to: day, preset: nil)
            pending = day
        }
    }

    private func legend(_ color: Color, _ text: String) -> some View {
        HStack(spacing: 6) {
            Circle().fill(color).frame(width: 7, height: 7)
            Text(text).font(Theme.text(13)).foregroundStyle(Theme.text2)
        }
    }

    @ViewBuilder private func status(_ runs: [Run]) -> some View {
        if let range {
            let n = runs.filter { range.contains(RunsLogic.day($0)) }.count
            (Text(range.label).bold() + Text(" · \(Stats.plural(n, "run"))") + Text(pending != nil ? " · now pick the last day" : ""))
                .font(Theme.text(14)).foregroundStyle(Theme.text)
        } else {
            Text("Pick a day or a range.").font(Theme.text(14)).foregroundStyle(Theme.text2)
        }
    }
}
