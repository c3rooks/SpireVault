import AppKit
import SwiftUI

/// SpireVault Sync's only window: the two steps that turn the extension on
/// in Safari. The work happens in the extension; the app does not need to be
/// open for runs to sync.
@main
struct SpireVaultSyncApp: App {
    @NSApplicationDelegateAdaptor(AppDelegate.self) private var appDelegate

    var body: some Scene {
        Window("SpireVault Sync", id: "setup") {
            SetupView()
        }
        .windowResizability(.contentSize)
        .windowStyle(.hiddenTitleBar)
    }
}

final class AppDelegate: NSObject, NSApplicationDelegate {
    func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool {
        true
    }
}
