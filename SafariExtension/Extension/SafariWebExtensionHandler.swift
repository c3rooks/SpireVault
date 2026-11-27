import AppKit
import SafariServices
import SaveReader
import os

/// The native half of SpireVault Sync. Safari hands it the background
/// script's messages (WebExtension/native.js): "status", "list", "read" and
/// "open-app". SaveReader answers them, and only ever reads inside
/// ~/Library/Application Support/SlayTheSpire2; the sandbox
/// (Extension.entitlements) allows nothing else either.
final class SafariWebExtensionHandler: NSObject, NSExtensionRequestHandling {
    private static let endpoint = NativeEndpoint(
        reader: SaveFolderReader(policy: .standard()),
        openApp: { SafariWebExtensionHandler.openContainingApp() }
    )

    private static let log = Logger(subsystem: "com.coreycrooks.spirevault.sync.extension", category: "native")

    func beginRequest(with context: NSExtensionContext) {
        let item = context.inputItems.first as? NSExtensionItem
        let message = item?.userInfo?[SFExtensionMessageKey]
        let reply = Self.endpoint.handle(message)
        // The operation and the outcome only: paths hold the computer's user name.
        let op = (message as? [String: Any])?["op"] as? String ?? "?"
        if reply["ok"] as? Bool == true {
            Self.log.debug("\(op, privacy: .public): ok")
        } else {
            let reason = reply["reason"] as? String ?? "?"
            Self.log.notice("refused \(op, privacy: .public): \(reason, privacy: .public)")
        }
        let response = NSExtensionItem()
        response.userInfo = [SFExtensionMessageKey: reply]
        context.completeRequest(returningItems: [response], completionHandler: nil)
    }

    /// Opens SpireVault Sync.app, which carries this extension in Contents/PlugIns.
    private static func openContainingApp() -> Bool {
        let appURL = Bundle.main.bundleURL
            .deletingLastPathComponent() // PlugIns
            .deletingLastPathComponent() // Contents
            .deletingLastPathComponent() // SpireVault Sync.app
        guard appURL.pathExtension == "app" else { return false }
        NSWorkspace.shared.openApplication(at: appURL, configuration: NSWorkspace.OpenConfiguration())
        return true
    }
}
