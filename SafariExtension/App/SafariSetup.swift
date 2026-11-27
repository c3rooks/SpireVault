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

    static let appURL = URL(string: "https://app.spirevault.app/")!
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
