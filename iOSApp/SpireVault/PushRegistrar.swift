import UIKit
import UserNotifications

/// Turns this phone's co-op pings on and off.
///
/// On: ask iOS for permission (once), register with Apple for a device token,
/// and hand that token to the Worker, which adds this phone to the player's
/// Devices list. A match then pings every device on the list.
@MainActor
final class PushRegistrar {
    static let shared = PushRegistrar()

    struct Result: Sendable {
        let ok: Bool
        let deviceID: String?
        let message: String?
    }

    private var tokenWaiters: [CheckedContinuation<String?, Never>] = []

    /// Called from the web page's ping switch (Bridge, `push-enable`).
    func enable(branch: String, looking: Bool) async -> Result {
        guard SessionStore.load() != nil else {
            return Result(ok: false, deviceID: nil, message: "Sign in with Steam first, then turn pings on.")
        }
        let center = UNUserNotificationCenter.current()
        let granted = (try? await center.requestAuthorization(options: [.alert, .sound, .badge])) ?? false
        guard granted else {
            return Result(
                ok: false, deviceID: nil,
                message: "Notifications are off for SpireVault. Turn them on in Settings > Notifications > SpireVault to get pings."
            )
        }
        guard let token = await deviceToken() else {
            return Result(ok: false, deviceID: nil, message: "Apple didn't give this phone a push address. Try again in a moment.")
        }
        do {
            let reply = try await CoopAPI.registerDevice(token: token, branch: branch, looking: looking)
            SessionStore.deviceID = reply.deviceId
            return Result(ok: reply.ok, deviceID: reply.deviceId, message: nil)
        } catch .signedOut {
            return Result(ok: false, deviceID: nil, message: "Your sign-in ran out. Sign in with Steam again, then turn pings on.")
        } catch .server(_, let code) where code == "apns_disabled" {
            return Result(ok: false, deviceID: nil, message: "Pings for the app aren't switched on yet. Keep SpireVault open while you wait.")
        } catch {
            return Result(ok: false, deviceID: nil, message: "Couldn't reach SpireVault to save your pings. Try again in a moment.")
        }
    }

    /// Off for this phone only (Bridge, `push-disable`). Returns whether any
    /// other device of the player's still gets pings.
    func disable() async -> (ok: Bool, pushOn: Bool?) {
        guard let id = SessionStore.deviceID else { return (true, nil) }
        do {
            let reply = try await CoopAPI.removeDevice(id: id)
            SessionStore.deviceID = nil
            return (reply.ok, reply.pushOn)
        } catch {
            return (false, nil)
        }
    }

    // MARK: - Device token (AppDelegate forwards Apple's answer here)

    private func deviceToken() async -> String? {
        await withCheckedContinuation { continuation in
            tokenWaiters.append(continuation)
            if tokenWaiters.count == 1 {
                UIApplication.shared.registerForRemoteNotifications()
            }
        }
    }

    func didRegister(deviceToken: Data) {
        resolve(PushRegistrar.hex(deviceToken))
    }

    func didFailToRegister(_ error: Error) {
        resolve(nil)
    }

    private func resolve(_ token: String?) {
        let waiters = tokenWaiters
        tokenWaiters = []
        waiters.forEach { $0.resume(returning: token) }
    }

    /// Apple's token bytes as lowercase hex, the form the Worker expects.
    nonisolated static func hex(_ data: Data) -> String {
        data.map { String(format: "%02x", $0) }.joined()
    }
}
