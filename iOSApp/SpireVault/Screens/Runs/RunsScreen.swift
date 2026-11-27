import SwiftUI

/// The Runs tab: filters, then the climbs grouped by day, newest first;
/// tapping one opens its details (views-runs.js runsHtml).
struct RunsScreen: View {
    @Environment(AppModel.self) private var app
    @State private var filter = RunFilter.load()
    @State private var range: DayRange?
    @State private var limit = RunsLogic.pageSize
    @State private var open: Run?
    @State private var calendarOpen = false
    @State private var copied: String?

    var body: some View {
        let all = app.runs.runs
        let shown = RunsLogic.apply(all, filter: filter, range: range)
        let maxFloor = max(1, all.map(\.floorReached).max() ?? 1)
        TabPage(title: "Recent Runs", subtitle: "Search, filter and compare your runs.", header: .title) {
            VStack(spacing: 26) {
                RunFilters(runs: all, filter: $filter, range: $range, shownCount: shown.count, openCalendar: { calendarOpen = true }) {
                    filter = RunFilter()
                    range = nil
                }
                VStack(alignment: .leading, spacing: 4) {
                    Text("Run history").font(Theme.heading(26)).inkTitle(shadow: 2)
                    Text("Newest first · open a run for its act path, relics and deck").font(Theme.text(14)).foregroundStyle(Theme.text2)
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                if shown.isEmpty {
                    VStack(spacing: 14) {
                        Stamp(text: "No runs", result: .abandon)
                        Text("Nothing matches these filters.").font(Theme.text(15)).foregroundStyle(Theme.text2)
                        Button("Clear filters") { filter = RunFilter(); range = nil }
                            .font(Theme.text(15, .heavy)).foregroundStyle(Theme.ink)
                            .padding(.horizontal, 18).frame(height: 44)
                            .buttonStyle(InkSquareStyle(fill: Theme.paper))
                    }
                    .padding(.vertical, 30)
                } else {
                    list(Array(shown.prefix(limit)), maxFloor: maxFloor)
                    more(total: shown.count)
                }
            }
        }
        .onChange(of: filter) { _, now in now.save(); limit = RunsLogic.pageSize }
        .onChange(of: range) { _, _ in limit = RunsLogic.pageSize }
        .sheet(item: $open) { run in
            RunSheet(run: run)
                .presentationDetents([.large])
                .presentationDragIndicator(.hidden)
                .presentationBackground(Theme.paper)
        }
        .sheet(isPresented: $calendarOpen) {
            RunCalendar(runs: all, filter: filter, range: $range)
                .presentationDetents([.large])
                .presentationBackground(Theme.page)
        }
        .overlay(alignment: .bottom) { ToastView(text: $copied) }
    }

    private func list(_ runs: [Run], maxFloor: Int) -> some View {
        LazyVStack(alignment: .leading, spacing: 14) {
            ForEach(Array(runs.enumerated()), id: \.element.id) { index, run in
                let label = range == nil ? RunsLogic.group(run) : RunsLogic.dayGroup(run)
                let previous = index > 0 ? (range == nil ? RunsLogic.group(runs[index - 1]) : RunsLogic.dayGroup(runs[index - 1])) : nil
                if label != previous {
                    HStack(spacing: 12) {
                        Text(label).font(Theme.heading(19)).foregroundStyle(Theme.gold)
                        DottedRule()
                    }
                    .padding(.top, index == 0 ? 0 : 10)
                    .accessibilityAddTraits(.isHeader)
                }
                Button { open = run } label: {
                    RunRow(run: run, maxFloor: maxFloor) {
                        UIPasteboard.general.string = RunsLogic.link(run)
                        copied = "Run link copied. Paste it anywhere."
                    }
                }
                .buttonStyle(PressableCard())
            }
        }
    }

    @ViewBuilder private func more(total: Int) -> some View {
        let remaining = total - min(limit, total)
        if remaining > 0 {
            VStack(spacing: 12) {
                (Text("Showing ") + Text("\(min(limit, total))").bold() + Text(" of ") + Text("\(total)").bold())
                    .font(Theme.text(14)).foregroundStyle(Theme.text2)
                HStack(spacing: 10) {
                    Button { limit += RunsLogic.pageSize } label: {
                        Text("Show \(min(RunsLogic.pageSize, remaining)) more").font(Theme.text(15, .heavy)).foregroundStyle(Theme.ink)
                            .padding(.horizontal, 18).frame(height: 46)
                    }
                    .buttonStyle(InkSquareStyle(fill: Theme.paper))
                    Button { limit = .max } label: {
                        Text("Show all \(total)").font(Theme.text(15, .heavy)).foregroundStyle(Theme.text)
                            .padding(.horizontal, 18).frame(height: 46)
                    }
                    .buttonStyle(InkSquareStyle(fill: Theme.surface2))
                }
            }
            .frame(maxWidth: .infinity)
        } else if total > RunsLogic.pageSize {
            Text("All \(total) runs shown").font(Theme.text(14)).foregroundStyle(Theme.text2).frame(maxWidth: .infinity)
        }
    }
}

struct DottedRule: View {
    var body: some View {
        GeometryReader { geo in
            Path { path in
                path.move(to: CGPoint(x: 0, y: 1))
                path.addLine(to: CGPoint(x: geo.size.width, y: 1))
            }
            .stroke(Theme.gold.opacity(0.55), style: StrokeStyle(lineWidth: 2, lineCap: .round, dash: [0.5, 4]))
        }
        .frame(height: 2)
        .accessibilityHidden(true)
    }
}

// MARK: - Filters

private struct RunFilters: View {
    let runs: [Run]
    @Binding var filter: RunFilter
    @Binding var range: DayRange?
    let shownCount: Int
    let openCalendar: () -> Void
    let clear: () -> Void

    var body: some View {
        let hasOffLadder = runs.contains { $0.offLadderMode != nil }
        let hasCoop = runs.contains(where: \.isCoop)
        let tiersOff = filter.mode == "blitz" || filter.mode == "dread"
        let filtered = filter != RunFilter() || range != nil
        VStack(alignment: .leading, spacing: 14) {
            HStack(spacing: 10) {
                Image(systemName: "magnifyingglass").font(.system(size: 16, weight: .bold)).foregroundStyle(Theme.text2)
                TextField("", text: $filter.search, prompt: Text("Search runs").foregroundStyle(Theme.text3))
                    .font(Theme.text(16, .medium)).foregroundStyle(Theme.text)
                    .textInputAutocapitalization(.never).autocorrectionDisabled()
                    .submitLabel(.search)
                if !filter.search.isEmpty {
                    Button { filter.search = "" } label: { Image(systemName: "xmark.circle.fill").foregroundStyle(Theme.text3) }
                        .accessibilityLabel("Clear the search")
                }
            }
            .padding(.horizontal, 16)
            .frame(height: 50)
            .background(Capsule().fill(Theme.pageDeep))
            group("Outcome", choices: [("all", "All"), ("wins", "Wins"), ("losses", "Losses")], value: $filter.outcome)
            if hasOffLadder {
                let modes = [("all", "All"), ("standard", "Standard")] + ["blitz", "dread"].filter { mode in runs.contains { $0.offLadderMode == mode } }.map { ($0, $0.capitalized) }
                group("Mode", choices: modes, value: Binding(get: { filter.mode }, set: { mode in
                    filter.mode = mode
                    if mode == "blitz" || mode == "dread" { filter.tier = "all" }
                }))
            }
            if hasCoop {
                let parties = [("all", "All")] + (runs.contains { !$0.isCoop } ? [("solo", "Solo")] : []) + [("coop", "Co-op")]
                group("Party", choices: parties, value: $filter.party)
            }
            group("Ascension", choices: RunFilter.tiers.map { ($0.id, $0.label) }, value: $filter.tier, disabled: tiersOff ? Set(RunFilter.tiers.map(\.id).filter { $0 != "all" }) : [])
            let played = Set(runs.map(\.character))
            group("Character", choices: [("all", "All")] + Names.roster.map { ($0, Names.character($0)) }, value: $filter.character,
                  disabled: Set(Names.roster.filter { !played.contains($0) }), dots: true)
            Eyebrow(text: "Date")
            HStack(spacing: 8) {
                Button(action: openCalendar) {
                    HStack(spacing: 8) {
                        Image(systemName: "calendar").font(.system(size: 14, weight: .bold))
                        Text(range?.label ?? "Any date").font(Theme.text(15, .heavy))
                        Image(systemName: "chevron.down").font(.system(size: 11, weight: .heavy))
                    }
                    .foregroundStyle(range == nil ? Theme.text : Theme.onPaper)
                    .padding(.horizontal, 16).frame(height: 44)
                    .background(Capsule().fill(range == nil ? Theme.pageDeep : Theme.gold))
                }
                .buttonStyle(.plain)
                .accessibilityLabel(range == nil ? "Date: any date. Open the calendar" : "Date: \(range?.label ?? ""). Change dates")
                if range != nil {
                    Button { range = nil } label: {
                        Image(systemName: "xmark").font(.system(size: 12, weight: .heavy)).foregroundStyle(Theme.text)
                            .frame(width: 36, height: 36).background(Circle().fill(Theme.pageDeep))
                    }
                    .accessibilityLabel("Clear the date filter")
                }
            }
            DashedRule()
            HStack {
                if filtered {
                    (Text("Showing ") + Text("\(shownCount)").bold() + Text(" of ") + Text("\(runs.count)").bold() + Text(" runs") + Text(range.map { " · \($0.label)" } ?? ""))
                        .font(Theme.text(14)).foregroundStyle(Theme.text)
                    Spacer()
                    Button("Clear filters", action: clear).font(Theme.text(14, .heavy)).foregroundStyle(Theme.gold)
                } else {
                    (Text("All ") + Text("\(runs.count)").bold() + Text(runs.count == 1 ? " run" : " runs"))
                        .font(Theme.text(14)).foregroundStyle(Theme.text)
                }
            }
        }
        .padding(18)
        .inkPanel()
        .sensoryFeedback(.selection, trigger: filter)
    }

    private func group(_ title: String, choices: [(String, String)], value: Binding<String>, disabled: Set<String> = [], dots: Bool = false) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            Eyebrow(text: title)
            ScrollView(.horizontal) {
                HStack(spacing: 8) {
                    ForEach(choices, id: \.0) { id, label in
                        let on = value.wrappedValue == id || (disabled.contains(value.wrappedValue) && id == "all")
                        let off = disabled.contains(id)
                        Button { if !off { value.wrappedValue = id } } label: {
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

// MARK: - Row

/// One climb in the list: plate, name and ascension, day, floor, time,
/// a stamp, and link / share buttons.
struct RunRow: View {
    let run: Run
    let maxFloor: Int
    let copyLink: () -> Void

    var body: some View {
        let color = Names.color(run.character)
        let result = RunsLogic.result(run)
        HStack(alignment: .top, spacing: 14) {
            Plate(character: run.character).frame(width: 52, height: 52).padding(.top, 14)
            VStack(alignment: .leading, spacing: 6) {
                HStack(spacing: 8) {
                    Text(Names.character(run.character)).font(Theme.text(16, .heavy)).foregroundStyle(Theme.text)
                        .lineLimit(1).minimumScaleFactor(0.8)
                    Text(Stats.ascText(run)).font(Theme.text(13, .heavy)).foregroundStyle(Theme.gold)
                        .padding(.horizontal, 8).frame(height: 22).background(Capsule().fill(Theme.ink))
                    if run.isCoop { tag("Co-op") }
                    if RunsLogic.isCustom(run) { tag("Custom") }
                }
                Text(run.endedAt.formatted(.dateTime.month(.abbreviated).day().year()))
                    .font(Theme.text(14, .medium)).foregroundStyle(Theme.text2)
                HStack(alignment: .firstTextBaseline, spacing: 16) {
                    HStack(alignment: .firstTextBaseline, spacing: 6) {
                        Text("\(run.floorReached)").font(Theme.display(26)).foregroundStyle(Theme.text).fixedSize()
                        Text("FLOOR").font(Theme.text(12, .heavy)).tracking(1.2).foregroundStyle(Theme.text2).fixedSize()
                    }
                    if run.playTimeSeconds > 0 {
                        Text(Stats.playTimeStrict(run.playTimeSeconds)).font(Theme.text(16, .heavy)).foregroundStyle(Theme.text).monospacedDigit().fixedSize()
                    }
                }
            }
            .padding(.vertical, 14)
            .layoutPriority(1)
            Spacer(minLength: 0)
            VStack(alignment: .trailing, spacing: 14) {
                Stamp(text: RunsLogic.stamp(result), result: result).padding(.top, 14)
                HStack(spacing: 8) {
                    Button(action: copyLink) {
                        Image(systemName: "link").font(.system(size: 15, weight: .bold)).foregroundStyle(Theme.text).frame(width: 44, height: 44)
                    }
                    .buttonStyle(InkSquareStyle(fill: Theme.pageDeep))
                    .accessibilityLabel("Copy a direct link to this run")
                    ShareLink(item: URL(string: RunsLogic.link(run))!, message: Text(shareText)) {
                        Image(systemName: "square.and.arrow.up").font(.system(size: 15, weight: .bold)).foregroundStyle(Theme.text).frame(width: 44, height: 44)
                            .inkPanel(Theme.pageDeep, radius: Theme.radiusSmall + 2, shadow: 3)
                    }
                    .accessibilityLabel("Share this run")
                }
                .padding(.bottom, 12)
            }
        }
        .padding(.leading, 18)
        .padding(.trailing, 12)
        .background(Theme.surface1)
        .overlay(alignment: .leading) { Rectangle().fill(color).frame(width: 7) }
        .clipShape(RoundedRectangle(cornerRadius: Theme.radiusLarge, style: .continuous))
        .inkPanel(radius: Theme.radiusLarge)
        .accessibilityElement(children: .contain)
        .accessibilityLabel("Open run details: \(Names.character(run.character)) \(Stats.ascText(run))\(run.isCoop ? " co-op" : "")\(RunsLogic.isCustom(run) ? " custom" : "") \(RunsLogic.stamp(result).lowercased())\(run.floorReached > 0 ? " on floor \(run.floorReached)" : "")")
    }

    private var shareText: String {
        "\(Names.character(run.character)) \(Stats.ascText(run)) · \(RunsLogic.stamp(RunsLogic.result(run))) on floor \(run.floorReached) · SpireVault"
    }

    private func tag(_ text: String) -> some View {
        Text(text).font(Theme.text(11, .heavy)).foregroundStyle(Theme.text)
            .padding(.horizontal, 7).frame(height: 20).background(Capsule().fill(Theme.surface2))
    }
}

/// The character in a round plate lit in their color.
struct Plate: View {
    let character: String

    var body: some View {
        let color = Names.color(character)
        ZStack(alignment: .bottom) {
            Circle().fill(RadialGradient(colors: [color.opacity(0.95), color.opacity(0.35)], center: .bottom, startRadius: 2, endRadius: 40))
                .background(Circle().fill(Theme.ink))
            ArtImage([Names.figure(character)])
                .frame(height: 64)
                .offset(y: 4)
                .clipShape(Circle())
        }
        .overlay(Circle().strokeBorder(Theme.ink, lineWidth: Theme.outline))
        .accessibilityHidden(true)
    }
}

/// The rubber stamp: Victory / Defeat / Abandoned, tilted, in its color.
struct Stamp: View {
    let text: String
    let result: RunsLogic.Result
    var onPaper = false

    var body: some View {
        let color: Color = {
            switch result {
            case .win: return onPaper ? Color(hex: 0x2E8B57) : Theme.win
            case .loss: return Theme.loss
            case .abandon: return onPaper ? Theme.onPaper2 : Theme.text2
            }
        }()
        Text(text.uppercased())
            .font(Theme.display(13.5))
            .tracking(1.1)
            .lineLimit(1)
            .fixedSize()
            .foregroundStyle(color)
            .padding(.horizontal, 8).padding(.vertical, 3)
            .overlay(RoundedRectangle(cornerRadius: 5).strokeBorder(color, style: StrokeStyle(lineWidth: 2, dash: result == .abandon ? [5, 3] : [])))
            .padding(3)
            .overlay(RoundedRectangle(cornerRadius: 7).strokeBorder(color.opacity(result == .abandon ? 0 : 0.9), lineWidth: 1.5))
            .opacity(0.88)
            .rotationEffect(.degrees(result == .loss ? -6 : result == .win ? -4 : -3))
            .accessibilityLabel(text)
    }
}
