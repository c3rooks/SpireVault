import SwiftUI

/// Where a row on More leads.
enum MorePage: String, Hashable, CaseIterable {
    case ascensions, relics, cards, highlights, news, beta, settings

    var title: String {
        switch self {
        case .ascensions: return "Ascensions"
        case .relics: return "Top Relics"
        case .cards: return "Cards"
        case .highlights: return "Highlights"
        case .news: return "News"
        case .beta: return "Beta"
        case .settings: return "Settings"
        }
    }

    var symbol: String {
        switch self {
        case .ascensions: return "chart.bar.fill"
        case .relics: return "sparkles"
        case .cards: return "rectangle.portrait.on.rectangle.portrait.fill"
        case .highlights: return "star.fill"
        case .news: return "newspaper.fill"
        case .beta: return "flask.fill"
        case .settings: return "gearshape"
        }
    }
}

/// The More tab: everything that isn't in the bar, in the site's groups
/// (Web/lib/ui/mobile-nav.js): Stats, Community, and You.
struct MoreScreen: View {
    @Environment(AppModel.self) private var app
    @State private var path: [MorePage] = []
    @AppStorage("more.newsSeen") private var newsSeen = ""

    var body: some View {
        NavigationStack(path: $path) {
            ScrollView {
                VStack(alignment: .leading, spacing: 26) {
                    Text("More").font(Theme.display(40)).inkTitle().rotationEffect(.degrees(-2), anchor: .leading)
                        .padding(.top, 18).accessibilityAddTraits(.isHeader)
                    group("Stats", [.ascensions, .relics, .cards])
                    group("Community", [.highlights, .news, .beta])
                    you
                    AppFooter().padding(.top, 6)
                }
                .padding(.horizontal, 16)
            }
            .scrollIndicators(.hidden)
            .pageBackground()
            .navigationTitle("More")
            .toolbar(.hidden, for: .navigationBar)
            .safeAreaInset(edge: .top, spacing: 0) { AppTopBar() }
            .navigationDestination(for: MorePage.self) { page in destination(page) }
        }
    }

    @ViewBuilder private func destination(_ page: MorePage) -> some View {
        switch page {
        case .ascensions: AscensionsScreen()
        case .relics: RelicsScreen()
        case .cards: CardsScreen()
        case .highlights: HighlightsScreen()
        case .news: NewsScreen()
        case .beta: BetaScreen()
        case .settings: SettingsScreen()
        }
    }

    private func group(_ title: String, _ pages: [MorePage]) -> some View {
        VStack(alignment: .leading, spacing: 12) {
            HStack(spacing: 12) {
                Eyebrow(text: title)
                DashedRule()
            }
            HStack(spacing: 12) {
                ForEach(pages, id: \.self) { page in
                    NavigationLink(value: page) {
                        VStack(spacing: 10) {
                            Image(systemName: page.symbol)
                                .font(.system(size: 17, weight: .bold))
                                .foregroundStyle(Theme.gold)
                                .frame(width: 44, height: 44)
                                .background(Circle().fill(Theme.ink))
                            Text(page.title).font(Theme.text(15, .heavy)).foregroundStyle(Theme.text)
                                .lineLimit(1).minimumScaleFactor(0.8)
                        }
                        .frame(maxWidth: .infinity, minHeight: 108)
                        .inkPanel(Theme.surface2, radius: Theme.radius)
                        .overlay(alignment: .topTrailing) {
                            if app.isGuest && (page == .highlights || page == .beta) {
                                Image(systemName: "lock.fill").font(.system(size: 11, weight: .heavy)).foregroundStyle(Theme.ink)
                                    .frame(width: 24, height: 24).background(Circle().fill(Theme.gold)).offset(x: 6, y: -8)
                                    .accessibilityLabel("Locked. Sign in with Steam to open.")
                            }
                        }
                        .overlay(alignment: .top) {
                            if page == .news && newsSeen != NewsFeed.latestStamp {
                                Text("NEW").font(Theme.text(11, .heavy)).tracking(1).foregroundStyle(Theme.ink)
                                    .padding(.horizontal, 9).frame(height: 22)
                                    .background(Capsule().fill(Theme.info))
                                    .overlay(Capsule().strokeBorder(Theme.ink, lineWidth: 1.5))
                                    .offset(y: -11)
                            }
                        }
                    }
                    .buttonStyle(PressableCard())
                    .simultaneousGesture(TapGesture().onEnded { if page == .news { newsSeen = NewsFeed.latestStamp } })
                }
            }
        }
    }

    private var you: some View {
        VStack(alignment: .leading, spacing: 12) {
            HStack(spacing: 12) {
                Eyebrow(text: "You")
                DashedRule()
            }
            VStack(spacing: 0) {
                if app.isGuest {
                    VStack(alignment: .leading, spacing: 8) {
                        Button { Task { await app.signIn() } } label: {
                            Label("Sign in with Steam", systemImage: "person.crop.circle.badge.checkmark").frame(maxWidth: .infinity)
                        }
                        .buttonStyle(InkButtonStyle())
                        Text("Optional. Unlocks Co\u{2011}op, Highlights and Beta.").font(Theme.text(13)).foregroundStyle(Theme.text3)
                        Button("Back to the start") { app.leaveSample() }
                            .font(Theme.text(14, .heavy)).foregroundStyle(Theme.text2).padding(.top, 4)
                    }
                    .padding(.bottom, 12)
                }
                if let player = app.player {
                    HStack(spacing: 12) {
                        ArtImage([player.avatar.flatMap(URL.init(string:))], contentMode: .fill)
                            .background { ZStack { Theme.surface2; Image("Crest").resizable().scaledToFit().padding(4) } }
                            .frame(width: 40, height: 40)
                            .clipShape(Circle())
                            .overlay(Circle().strokeBorder(Theme.ink, lineWidth: Theme.outline))
                        VStack(alignment: .leading, spacing: 2) {
                            Text(player.persona).font(Theme.text(16, .heavy)).foregroundStyle(Theme.text)
                            let status: (String, Color) = {
                                switch app.runs.status {
                                case .failed(.signedOut): return ("Sign in to continue", Theme.accent)
                                case .failed: return ("Trouble reaching server", Theme.loss)
                                case .loading, .idle: return ("Connecting…", Theme.gold)
                                case .loaded: return ("Live on the feed", Theme.win)
                                }
                            }()
                            HStack(spacing: 6) {
                                Circle().fill(status.1).frame(width: 8, height: 8)
                                    .background(Circle().fill(status.1.opacity(0.25)).padding(-3))
                                Text(status.0).font(Theme.text(13, .medium)).foregroundStyle(status.0 == "Live on the feed" ? Theme.text2 : status.1)
                            }
                        }
                        Spacer()
                    }
                    .padding(14)
                    .background(RoundedRectangle(cornerRadius: Theme.radius, style: .continuous).fill(Theme.surface2))
                    .overlay(RoundedRectangle(cornerRadius: Theme.radius, style: .continuous).strokeBorder(Theme.ink, lineWidth: Theme.outline))
                    .padding(.bottom, 12)
                }
                VStack(spacing: 0) {
                    NavigationLink(value: MorePage.settings) {
                        row(symbol: "gearshape", title: "Settings", sub: "Your climbs, export & import, preferences")
                    }
                    DashedRule().padding(.horizontal, 14)
                    NavigationLink(value: MorePage.settings) {
                        HStack(spacing: 14) {
                            Image(systemName: "paintpalette").font(.system(size: 18, weight: .semibold)).foregroundStyle(Theme.text).frame(width: 30)
                            VStack(alignment: .leading, spacing: 2) {
                                Text("Look & theme").font(Theme.text(16, .heavy)).foregroundStyle(Theme.text)
                                Text(ThemeStore.shared.palette.name).font(Theme.text(13)).foregroundStyle(Theme.text2)
                            }
                            Spacer()
                            ThemeChip(palette: ThemeStore.shared.palette)
                            Image(systemName: "chevron.right").font(.system(size: 13, weight: .heavy)).foregroundStyle(Theme.text2)
                        }
                        .padding(14)
                        .contentShape(Rectangle())
                    }
                }
                .background(RoundedRectangle(cornerRadius: Theme.radius, style: .continuous).fill(Theme.surface1))
                .overlay(RoundedRectangle(cornerRadius: Theme.radius, style: .continuous).strokeBorder(Theme.ink, lineWidth: Theme.outline))
            }
            .buttonStyle(.plain)
        }
    }

    private func row(symbol: String, title: String, sub: String) -> some View {
        HStack(spacing: 14) {
            Image(systemName: symbol).font(.system(size: 18, weight: .semibold)).foregroundStyle(Theme.text).frame(width: 30)
            VStack(alignment: .leading, spacing: 2) {
                Text(title).font(Theme.text(16, .heavy)).foregroundStyle(Theme.text)
                Text(sub).font(Theme.text(13)).foregroundStyle(Theme.text2)
            }
            Spacer()
            Image(systemName: "chevron.right").font(.system(size: 13, weight: .heavy)).foregroundStyle(Theme.text2)
        }
        .padding(14)
        .contentShape(Rectangle())
    }
}
