import SwiftUI
import UIKit

/// Signed in: the five tabs. Signed out: Steam sign-in.
struct RootView: View {
    @Environment(AppModel.self) private var app
    @Environment(\.scenePhase) private var phase

    var body: some View {
        Group {
            if let player = app.player {
                tabs
                    .task(id: player.steamID) { await app.runs.start(for: player.steamID) }
                    .task(id: player.steamID) { await keepFresh() }
            } else if app.isGuest {
                tabs
            } else {
                SignInView()
            }
        }
        // A tapped ping opens Co-op (where the party is), now or once the
        // app has drawn (AppRouter keeps it until then).
        .onReceive(NotificationCenter.default.publisher(for: .spireVaultOpenPath)) { _ in openPendingRoute() }
        .onAppear { openPendingRoute() }
        .confirmationDialog("Sign out of SpireVault on this phone?", isPresented: Binding(get: { app.askSignOut }, set: { app.askSignOut = $0 }), titleVisibility: .visible) {
            Button("Sign out", role: .destructive) { Task { await app.signOut() } }
        } message: {
            Text("Your other devices stay signed in.")
        }
        .onChange(of: phase) { _, now in
            switch now {
            case .active:
                Task { await app.runs.pullIfDue(after: RunStore.returnGap) }
            case .background:
                LastVisit.stamp(runCount: app.runs.runs.count)
            default:
                break
            }
        }
        .onChange(of: app.runs.status) { _, status in
            if status == .failed(.signedOut) { app.sessionEnded() }
        }
        .onChange(of: app.runs.runs.count) { _, _ in
            ThemeStore.shared.setMain(Report(runs: app.runs.runs).byCharacter.first?.key)
        }
    }

    private var tabs: some View {
        @Bindable var app = app
        return TabView(selection: $app.tab) {
            NavigationStack { OverviewScreen() }
                .tabItem { Label("Overview", systemImage: "square.grid.2x2.fill") }
                .tag(AppModel.Tab.overview)
            NavigationStack { CharactersScreen() }
                .tabItem { Label("Characters", systemImage: "person.2.fill") }
                .tag(AppModel.Tab.characters)
            NavigationStack { RunsScreen() }
                .tabItem { Label("Runs", systemImage: "clock.fill") }
                .tag(AppModel.Tab.runs)
            NavigationStack { CoopScreen() }
                .tabItem { Label("Co-op", systemImage: "person.3.fill") }
                .tag(AppModel.Tab.coop)
            MoreScreen()
                .tabItem { Label("More", systemImage: "ellipsis") }
                .tag(AppModel.Tab.more)
        }
        .tint(Theme.gold)
        .background(Theme.page.ignoresSafeArea())
    }

    private func openPendingRoute() {
        guard app.player != nil, let path = AppRouter.takePendingPath() else { return }
        if path.hasPrefix("/coop") || path.hasPrefix("/party") { app.tab = .coop }
    }

    /// Every 5 minutes while the app is open, ask for new climbs.
    private func keepFresh() async {
        while !Task.isCancelled {
            try? await Task.sleep(for: .seconds(RunStore.openEvery))
            if phase == .active { await app.runs.pullIfDue(after: RunStore.openEvery) }
        }
    }

    /// Re-applies the bar colors to the bars already on screen (a new look).
    @MainActor
    static func restyleLiveBars() {
        let windows = UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }.flatMap(\.windows)
        func walk(_ controller: UIViewController?) {
            guard let controller else { return }
            if let tabs = controller as? UITabBarController {
                tabs.tabBar.standardAppearance = UITabBar.appearance().standardAppearance
                tabs.tabBar.scrollEdgeAppearance = UITabBar.appearance().scrollEdgeAppearance
            }
            if let nav = controller as? UINavigationController {
                nav.navigationBar.standardAppearance = UINavigationBar.appearance().standardAppearance
                nav.navigationBar.compactAppearance = UINavigationBar.appearance().compactAppearance
                nav.navigationBar.scrollEdgeAppearance = UINavigationBar.appearance().scrollEdgeAppearance
            }
            controller.children.forEach(walk)
            walk(controller.presentedViewController)
        }
        windows.forEach { walk($0.rootViewController) }
    }

    /// The bars drawn the Inked Codex way: deep indigo, gold titles in Grenze.
    static func styleBars() {
        let nav = UINavigationBarAppearance()
        nav.configureWithOpaqueBackground()
        nav.backgroundColor = UIColor(Theme.pageDeep)
        nav.shadowColor = .clear
        let shadow = NSShadow()
        shadow.shadowColor = UIColor(Theme.ink)
        shadow.shadowOffset = CGSize(width: 3, height: 3)
        shadow.shadowBlurRadius = 0
        if let large = UIFont(name: "GrenzeGotisch-Black", size: 42) {
            nav.largeTitleTextAttributes = [.font: large, .foregroundColor: UIColor(Theme.title), .shadow: shadow]
        }
        if let small = UIFont(name: "Grenze-ExtraBold", size: 20) {
            nav.titleTextAttributes = [.font: small, .foregroundColor: UIColor(Theme.title)]
        }
        let scrolled = nav.copy()
        UINavigationBar.appearance().standardAppearance = scrolled
        UINavigationBar.appearance().compactAppearance = scrolled
        let top = nav.copy()
        top.backgroundColor = UIColor(Theme.page)
        UINavigationBar.appearance().scrollEdgeAppearance = top

        let tab = UITabBarAppearance()
        tab.configureWithOpaqueBackground()
        tab.backgroundColor = UIColor(Theme.pageDeep)
        tab.shadowColor = UIColor(Theme.line)
        let item = UITabBarItemAppearance()
        let label = UIFont(name: "Figtree", size: 11).map { UIFontMetrics(forTextStyle: .caption2).scaledFont(for: $0) }
        item.normal.iconColor = UIColor(Theme.text3)
        item.normal.titleTextAttributes = [.foregroundColor: UIColor(Theme.text3)].merging(label.map { [.font: $0] } ?? [:]) { a, _ in a }
        item.selected.iconColor = UIColor(Theme.gold)
        item.selected.titleTextAttributes = [.foregroundColor: UIColor(Theme.gold)].merging(label.map { [.font: $0] } ?? [:]) { a, _ in a }
        tab.stackedLayoutAppearance = item
        tab.inlineLayoutAppearance = item
        tab.compactInlineLayoutAppearance = item
        UITabBar.appearance().standardAppearance = tab
        UITabBar.appearance().scrollEdgeAppearance = tab
    }
}

/// A tab that is not native yet.
struct ComingNext: View {
    let title: String
    let symbol: String

    var body: some View {
        VStack(spacing: 14) {
            Image(systemName: symbol).font(.system(size: 40, weight: .bold)).foregroundStyle(Theme.text3)
            Text("Coming next").font(Theme.heading(24)).inkTitle()
            Text("This screen is being rebuilt for iPhone.").font(Theme.text(15)).foregroundStyle(Theme.text2)
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .pageBackground()
        .navigationTitle(title)
    }
}
