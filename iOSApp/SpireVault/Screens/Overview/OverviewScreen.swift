import SwiftUI

/// The Overview tab: the same sections as the site's new look, drawn natively.
struct OverviewScreen: View {
    @Environment(AppModel.self) private var app
    @State private var model: OverviewModel?
    @State private var lastVisit = LastVisit.at
    @State private var lastVisitRuns = LastVisit.runs

    var body: some View {
        ScrollView {
            if let model, !model.runs.isEmpty {
                LazyVStack(spacing: 30) {
                    StageView(title: "Overview", subtitle: model.subtitle, torches: model.torches) { app.tab = .runs }
                        .padding(.horizontal, -16)
                    if app.isGuest { SampleBanner() }
                    HandCarousel(cards: model.hand)
                    if let visit = model.visit { VisitCard(visit: visit) }
                    WinRatePanel(winRate: model.winRate)
                    CharacterPanel(runs: model.runs)
                    SectionTitle(title: "Trends", sub: "win rate over time, and where climbs end")
                    TrendCard(trend: model.trend)
                    FloorsCard(bins: model.floors)
                    if !model.relics.isEmpty {
                        SectionTitle(title: "Top relics", sub: "by win rate, weighted by runs")
                        RelicList(relics: model.relics)
                    }
                    AppFooter().padding(.top, 10)
                }
                .padding(.horizontal, 16)
            } else {
                emptyOrLoading
            }
        }
        .scrollIndicators(.hidden)
        .refreshable { await app.runs.pull() }
        .pageBackground()
        .toolbar(.hidden, for: .navigationBar)
        .safeAreaInset(edge: .top, spacing: 0) { AppTopBar() }
        .task(id: RunsKey(app.runs.runs)) {
            model = OverviewModel(runs: app.runs.runs, lastVisit: lastVisit, lastVisitRuns: lastVisitRuns)
        }
    }

    @ViewBuilder private var emptyOrLoading: some View {
        VStack(spacing: 14) {
            switch app.runs.status {
            case .loading, .idle:
                ProgressView().tint(Theme.gold).padding(.top, 120)
                Text("Reading your climbs…").font(Theme.text(15)).foregroundStyle(Theme.text2)
            case .failed(.network):
                Text("Can't reach SpireVault").font(Theme.heading(24)).inkTitle().padding(.top, 120)
                Text("Check your connection, then pull down to try again.").font(Theme.text(15)).foregroundStyle(Theme.text2)
            default:
                Text("No climbs yet").font(Theme.heading(26)).inkTitle().padding(.top, 120)
                Text("Open SpireVault on the computer you play on. Your climbs come here by themselves.")
                    .font(Theme.text(15)).foregroundStyle(Theme.text2).multilineTextAlignment(.center)
            }
        }
        .padding(.horizontal, 32)
        .frame(maxWidth: .infinity)
    }
}

/// Changes when the set of climbs changes (count or newest).
private struct RunsKey: Hashable {
    let count: Int
    let newest: String?
    init(_ runs: [Run]) {
        count = runs.count
        newest = runs.first?.id
    }
}

/// A section title the site's way: the title, its note, and a dashed rule
/// running on to the edge, on one line ("Trends  win rate over time …  - - -").
struct SectionTitle: View {
    let title: String
    let sub: String

    var body: some View {
        ViewThatFits(in: .horizontal) {
            if sub.isEmpty {
                HStack(alignment: .firstTextBaseline, spacing: 14) {
                    Text(title).font(Theme.heading(24)).inkTitle(shadow: 2).fixedSize()
                    DashedRule().alignmentGuide(.firstTextBaseline) { $0[.bottom] + 5 }
                }
            }
            HStack(alignment: .firstTextBaseline, spacing: 12) {
                Text(title).font(Theme.heading(24)).inkTitle(shadow: 2).fixedSize()
                Text(sub).font(Theme.text(13, .medium)).foregroundStyle(Theme.text2).fixedSize()
                DashedRule().frame(minWidth: 24).alignmentGuide(.firstTextBaseline) { $0[.bottom] + 5 }
            }
            VStack(alignment: .leading, spacing: 4) {
                HStack(alignment: .firstTextBaseline, spacing: 12) {
                    Text(title).font(Theme.heading(24)).inkTitle(shadow: 2).fixedSize()
                    DashedRule().alignmentGuide(.firstTextBaseline) { $0[.bottom] + 5 }
                }
                Text(sub).font(Theme.text(13, .medium)).foregroundStyle(Theme.text2)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .accessibilityElement(children: .combine)
        .accessibilityAddTraits(.isHeader)
    }
}

/// The page's foot, as on the site.
struct AppFooter: View {
    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            Rectangle().fill(Theme.line).frame(height: 1).padding(.horizontal, -16).padding(.bottom, 10)
            Text("SpireVault · iPhone").font(Theme.text(14, .heavy)).foregroundStyle(Theme.text)
            Text("Free and fan-made. Not affiliated with Mega Crit Games.")
                .font(Theme.text(13)).foregroundStyle(Theme.text2)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(.bottom, 24)
    }
}

extension Text {
    /// Rules text with `**bold**` parts, as the site's `<strong>`.
    init(rich: String) {
        self.init((try? AttributedString(markdown: rich)) ?? AttributedString(rich))
    }
}

extension HandCard.Tone {
    var color: Color {
        switch self {
        case .win: return Theme.win
        case .loss: return Theme.loss
        case .accent: return Theme.accent
        case .gold: return Theme.gold
        case .violet: return Theme.violet
        case .info: return Theme.info
        }
    }
}
