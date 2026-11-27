import SwiftUI

/// SpireVault for iPhone: your climbs, streaks and co-op, drawn natively,
/// from the same account copy and server as the site.
@main
struct SpireVaultApp: App {
    @UIApplicationDelegateAdaptor(AppDelegate.self) private var appDelegate
    @State private var app: AppModel

    init() {
        Theme.registerFonts()
        ArtCache.configure()
        RootView.styleBars()
        _app = State(initialValue: AppModel())
    }

    var body: some Scene {
        WindowGroup {
            RootView()
                .environment(app)
                .preferredColorScheme(.dark)
        }
    }
}
