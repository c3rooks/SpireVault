import UIKit

/// Shows iOS's share sheet (Save to Files, Messages, Discord…) over the app.
@MainActor
enum Presenter {
    /// The view controller on top of the app's window right now.
    static var top: UIViewController? {
        let scenes = UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }
        let scene = scenes.first { $0.activationState == .foregroundActive } ?? scenes.first
        var controller = scene?.keyWindow?.rootViewController ?? scene?.windows.first?.rootViewController
        while let presented = controller?.presentedViewController { controller = presented }
        return controller
    }

    /// The share sheet. On iPad it is a popover and needs a place to point at.
    static func share(_ items: [Any], completion: (@MainActor (Bool) -> Void)? = nil) {
        guard let host = top, !items.isEmpty else {
            completion?(false)
            return
        }
        let sheet = UIActivityViewController(activityItems: items, applicationActivities: nil)
        sheet.completionWithItemsHandler = { _, completed, _, _ in
            MainActor.assumeIsolated { completion?(completed) }
        }
        if let popover = sheet.popoverPresentationController {
            popover.sourceView = host.view
            popover.sourceRect = CGRect(x: host.view.bounds.midX, y: host.view.bounds.midY, width: 1, height: 1)
            popover.permittedArrowDirections = []
        }
        host.present(sheet, animated: true)
    }
}
