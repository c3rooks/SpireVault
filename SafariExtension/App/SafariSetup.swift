import AppKit
import SafariServices
import os

/// Whether Safari has the extension turned on, and the two places the player
/// is sent: Safari's Extensions settings, and SpireVault in Safari.
@MainActor
final class SafariSetup: ObservableObject {
    enum ExtensionState: Equatable {
        case checking
        case on
        case off
        /// Safari did not answer (it may not know the extension yet: it does after this app's first launch).
        case unknown
    }

    /// Where "Open SpireVault" goes: SVAppURL in Info.plist (SV_APP_URL in project.yml),
    /// the local release copy in a Debug build and SpireVault itself in a Release one.
    /// Anything else falls back to SpireVault.
    static let appURL: URL = {
        let live = URL(string: "https://app.spirevault.app/")!
        guard let raw = Bundle.main.object(forInfoDictionaryKey: "SVAppURL") as? String,
              let url = URL(string: raw) else { return live }
        let isLive = url.scheme == "https" && url.host == "app.spirevault.app"
        let isLocal = url.scheme == "http" && url.host == "127.0.0.1"
        return isLive || isLocal ? url : live
    }()

    /// A test build Safari only loads while its Developer settings allow unsigned extensions.
    static var isTestBuild: Bool {
        #if DEBUG
        return true
        #else
        return false
        #endif
    }
    private static let safariID = "com.apple.Safari"
    private static let log = Logger(subsystem: "com.coreycrooks.spirevault.sync", category: "setup")

    /// The extension's bundle ID: this app's, plus ".extension" (project.yml).
    let extensionID = (Bundle.main.bundleIdentifier ?? "com.coreycrooks.spirevault.sync") + ".extension"

    @Published private(set) var state: ExtensionState = .checking

    func refresh() {
        SFSafariExtensionManager.getStateOfSafariExtension(withIdentifier: extensionID) { [weak self] state, error in
            if let error { Self.log.notice("Safari did not report the extension: \(error.localizedDescription, privacy: .public)") }
            let next: ExtensionState = error != nil ? .unknown : (state?.isEnabled == true ? .on : .off)
            Task { @MainActor in self?.state = next }
        }
    }

    func openSafariSettings() {
        SFSafariApplication.showPreferencesForExtension(withIdentifier: extensionID) { _ in }
    }

    func openSpireVault() {
        let configuration = NSWorkspace.OpenConfiguration()
        configuration.activates = true
        if let safari = NSWorkspace.shared.urlForApplication(withBundleIdentifier: Self.safariID) {
            NSWorkspace.shared.open([Self.appURL], withApplicationAt: safari, configuration: configuration)
        } else {
            NSWorkspace.shared.open(Self.appURL)
        }
    }
}
