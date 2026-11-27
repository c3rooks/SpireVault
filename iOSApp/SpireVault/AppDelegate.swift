import UIKit
import UserNotifications

/// Apple's push callbacks and the co-op ping buttons.
///
/// "Party found!" (category COOP_MATCHED) has two buttons:
///   On my way: the party sees "<you> is on the way" and you get five more minutes.
///   Pass:      gives your seat back at once.
/// Both are answered here, with the app closed, and neither opens the app.
/// Tapping the ping itself opens its page (the party, or Co-op).
@MainActor
final class AppDelegate: NSObject, UIApplicationDelegate, @preconcurrency UNUserNotificationCenterDelegate {
    func application(
        _ application: UIApplication,
        didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]? = nil
    ) -> Bool {
        let center = UNUserNotificationCenter.current()
        center.delegate = self
        center.setNotificationCategories(PingCategories.all)
        AppConfig.seedDebugSession()
        return true
    }

    func application(_ application: UIApplication, didRegisterForRemoteNotificationsWithDeviceToken deviceToken: Data) {
        PushRegistrar.shared.didRegister(deviceToken: deviceToken)
    }

    func application(_ application: UIApplication, didFailToRegisterForRemoteNotificationsWithError error: Error) {
        PushRegistrar.shared.didFailToRegister(error)
    }

    // A ping that arrives while the app is open still shows as a banner.
    func userNotificationCenter(
        _ center: UNUserNotificationCenter,
        willPresent notification: UNNotification
    ) async -> UNNotificationPresentationOptions {
        [.banner, .sound, .list]
    }

    func userNotificationCenter(
        _ center: UNUserNotificationCenter,
        didReceive response: UNNotificationResponse
    ) async {
        let info = response.notification.request.content.userInfo
        if let action = PingAction(rawValue: response.actionIdentifier) {
            // A failed step leaves the seat to the usual timers; nothing to show.
            try? await CoopAPI.partyStep(action)
            return
        }
        if response.actionIdentifier == UNNotificationDefaultActionIdentifier, let path = info["url"] as? String {
            AppRouter.open(path: path)
        }
    }
}

/// The notification buttons, by the category names the Worker sends
/// (Backend/src/coop-play-messages.ts).
enum PingCategories {
    static var all: Set<UNNotificationCategory> {
        let onMyWay = UNNotificationAction(identifier: PingAction.onMyWay.rawValue, title: "On my way", options: [])
        let pass = UNNotificationAction(identifier: PingAction.pass.rawValue, title: "Pass", options: [.destructive])
        return [
            UNNotificationCategory(identifier: "COOP_MATCHED", actions: [onMyWay, pass], intentIdentifiers: [], options: []),
            UNNotificationCategory(identifier: "COOP_ENDED", actions: [], intentIdentifiers: [], options: []),
            UNNotificationCategory(identifier: "COOP_LOOKING", actions: [], intentIdentifiers: [], options: []),
        ]
    }
}
