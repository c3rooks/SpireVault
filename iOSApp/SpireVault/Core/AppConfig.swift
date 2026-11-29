import Foundation

/// Where the web app and its API live, and which Apple push server this
/// build's device tokens belong to.
///
/// Release builds always use production. A Debug build can point at a local
/// test stack (README.md, "Testing in the Simulator"):
///
///     xcrun simctl spawn booted defaults write com.coreycrooks.spirevault webOrigin http://127.0.0.1:8796
enum AppConfig {
    static let productionOrigin = URL(string: "https://app.spirevault.app")!

    static var webOrigin: URL {
        #if DEBUG
        if let raw = UserDefaults.standard.string(forKey: "webOrigin"),
           let url = URL(string: raw),
           let scheme = url.scheme, scheme == "http" || scheme == "https",
           url.host != nil {
            return url
        }
        #endif
        return productionOrigin
    }

    /// Game art and fonts always come from the live site: it is the one that
    /// has every file (a local test stack may not), and the files never change
    /// under a name.
    static let assetOrigin = productionOrigin

    /// The Worker, reached through the web app's own `/api` proxy, so the app
    /// talks to one host. A real Bearer token passes through it untouched.
    static var apiBase: URL { webOrigin.appendingPathComponent("api") }

    /// "sandbox" for development builds, "production" for TestFlight and the
    /// App Store (set per configuration in project.yml).
    static var apnsEnvironment: String {
        let value = Bundle.main.object(forInfoDictionaryKey: "SVApnsEnvironment") as? String
        return value == "sandbox" ? "sandbox" : "production"
    }

    /// Debug only: a page to open first instead of the start page, such as
    /// the local dev sign-in (`/api/_dev-login?as=mako&next=/coop`).
    static var debugStartPath: String? {
        #if DEBUG
        return UserDefaults.standard.string(forKey: "startPath")
        #else
        return nil
        #endif
    }

    /// Debug only: seed the app's session for a local test stack, whose
    /// sandbox players never get a real sign-in hand-off
    /// ("<steamID>|<token>", or "<steamID>|<token>|<name to show>").
    static func seedDebugSession() {
        #if DEBUG
        guard let raw = UserDefaults.standard.string(forKey: "debugSession") else { return }
        let parts = raw.split(separator: "|", maxSplits: 2).map(String.init)
        let persona = parts.count == 3 ? parts[2] : parts.first ?? ""
        guard parts.count >= 2, let session = PlayerSession(steamID: parts[0], persona: persona, token: parts[1]) else { return }
        SessionStore.save(session)
        #endif
    }

    static var version: String {
        Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String ?? "1.0"
    }
}
