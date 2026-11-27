import SwiftUI

/// One tab's page, laid out like the site: the top bar, then either the
/// painted stage with the page title lettered on it or a plain lettered title,
/// then the tab's sections and the foot. Pull down to check for new climbs.
struct TabPage<Content: View>: View {
    enum Header { case stage, title, none }

    let title: String
    let subtitle: String
    var header: Header = .stage
    /// Opened from More: the system bar with a back button replaces the top
    /// bar, so swiping back from the edge works.
    var pushed = false
    @ViewBuilder let content: () -> Content

    @Environment(AppModel.self) private var app
    /// The page's own lettered title has scrolled under the bar.
    @State private var titleAway = false

    var body: some View {
        ScrollView {
            LazyVStack(spacing: 28) {
                headerView
                    .onGeometryChange(for: Bool.self) { geo in
                        geo.frame(in: .scrollView).minY < -90
                    } action: { away in
                        withAnimation(.easeOut(duration: 0.15)) { titleAway = away }
                    }
                if app.isGuest { SampleBanner() }
                content()
                AppFooter().padding(.top, 10)
            }
            .padding(.horizontal, 16)
        }
        .scrollIndicators(.hidden)
        .refreshable { await app.runs.pull() }
        .pageBackground()
        .modifier(PageChrome(title: title, pushed: pushed, showBarTitle: titleAway || header == .none))
    }

    @ViewBuilder private var headerView: some View {
                switch header {
                case .stage:
                    StageView(title: title, subtitle: subtitle, torches: torches) { app.tab = .runs }
                        .padding(.horizontal, -16)
                case .title:
                    PageTitle(title: title, subtitle: subtitle)
                case .none:
                    Color.clear.frame(height: 2)
                }
    }

    /// The newest ten climbs, oldest first, for the stage's torches.
    private var torches: [OverviewModel.Torch] {
        app.runs.runs.prefix(OverviewModel.torchRuns).reversed().map { OverviewModel.Torch(won: $0.won, id: $0.id) }
    }
}

/// A page title lettered straight on the page (tabs without a stage).
struct PageTitle: View {
    let title: String
    let subtitle: String

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            Text(title)
                .font(Theme.display(40))
                .inkTitle()
                .rotationEffect(.degrees(-2), anchor: .leading)
                .accessibilityAddTraits(.isHeader)
            Text(subtitle).font(Theme.text(15, .medium)).foregroundStyle(Theme.text)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(.top, 18)
    }
}

/// Top-level tabs show the site's top bar; pages opened from More show the
/// system bar (back to More, the page's name) in the same colors.
private struct PageChrome: ViewModifier {
    let title: String
    let pushed: Bool
    let showBarTitle: Bool

    func body(content: Content) -> some View {
        if pushed {
            content
                .navigationTitle(title)
                .navigationBarTitleDisplayMode(.inline)
                .toolbarBackground(Theme.pageDeep, for: .navigationBar)
                .toolbarBackground(.visible, for: .navigationBar)
                .toolbar {
                    ToolbarItem(placement: .principal) {
                        Text(title).font(Theme.heading(20)).foregroundStyle(Theme.title).lineLimit(1)
                            .opacity(showBarTitle ? 1 : 0)
                            .accessibilityHidden(!showBarTitle)
                    }
                }
        } else {
            content
                .toolbar(.hidden, for: .navigationBar)
                .safeAreaInset(edge: .top, spacing: 0) { AppTopBar() }
        }
    }
}

/// Shown on every page while looking around: these aren't your climbs yet.
struct SampleBanner: View {
    @Environment(AppModel.self) private var app

    var body: some View {
        HStack(spacing: 12) {
            Image(systemName: "eye.fill").font(.system(size: 15, weight: .bold)).foregroundStyle(Theme.ink)
                .frame(width: 36, height: 36).background(Circle().fill(Theme.gold))
            VStack(alignment: .leading, spacing: 2) {
                Text("Sample climbs").font(Theme.text(15, .heavy)).foregroundStyle(Theme.text)
                Text("Sign in with Steam to see your own.").font(Theme.text(13)).foregroundStyle(Theme.text2)
            }
            Spacer(minLength: 4)
            Button { Task { await app.signIn() } } label: {
                Text("Sign in").font(Theme.text(14, .heavy)).foregroundStyle(Theme.ink).padding(.horizontal, 12).frame(height: 36)
            }
            .buttonStyle(InkSquareStyle(fill: Theme.accent))
        }
        .padding(12)
        .inkPanel(Theme.surface2, radius: Theme.radius, shadow: 3)
    }
}

/// A page that needs Steam sign-in, while looking around (the site's lock).
struct LockedPanel: View {
    let eyebrow: String
    let title: String
    let text: String
    @Environment(AppModel.self) private var app

    var body: some View {
        VStack(alignment: .leading, spacing: 14) {
            Image(systemName: "lock.fill").font(.system(size: 18, weight: .bold)).foregroundStyle(Theme.ink)
                .frame(width: 44, height: 44).background(Circle().fill(Theme.gold))
                .overlay(Circle().strokeBorder(Theme.ink, lineWidth: Theme.outline))
            Eyebrow(text: eyebrow)
            Text(title).font(Theme.display(30)).inkTitle()
            Text(text).font(Theme.text(15)).foregroundStyle(Theme.text2).fixedSize(horizontal: false, vertical: true)
            Button { Task { await app.signIn() } } label: {
                Text("Sign in with Steam").frame(maxWidth: .infinity)
            }
            .buttonStyle(InkButtonStyle())
            Text("Free. Steam confirms who you are and never shares your password. Your stats, runs and News stay open without signing in.")
                .font(Theme.text(13)).foregroundStyle(Theme.text3)
        }
        .padding(20)
        .frame(maxWidth: .infinity, alignment: .leading)
        .inkPanel()
    }
}
