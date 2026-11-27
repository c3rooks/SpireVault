import Foundation

/// Where a tapped ping takes the player. A ping carries a path on the web
/// origin ("/party/<id>", "/coop"); anything else is ignored, so a ping can
/// never send the web view to another site.
@MainActor
enum AppRouter {
    private static var pendingPath: String?

    /// A ping was tapped: open its screen now, or as soon as the app has drawn.
    static func open(path: String) {
        guard url(forPath: path) != nil else { return }
        pendingPath = path
        NotificationCenter.default.post(name: .spireVaultOpenPath, object: path)
    }

    static func takePendingPath() -> String? {
        defer { pendingPath = nil }
        return pendingPath
    }

    /// The web URL for an in-app path, or nil when it isn't one.
    nonisolated static func url(forPath path: String) -> URL? {
        guard path.hasPrefix("/"), !path.hasPrefix("//"),
              path.range(of: #"^/[A-Za-z0-9/_\-?=&.]*$"#, options: .regularExpression) != nil
        else { return nil }
        return URL(string: path, relativeTo: AppConfig.webOrigin)?.absoluteURL
    }
}

extension Notification.Name {
    /// A tapped ping asked to open a path (RootView listens).
    static let spireVaultOpenPath = Notification.Name("SpireVaultOpenPath")
}
