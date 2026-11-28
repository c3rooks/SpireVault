import Foundation
import Observation

/// Who is signed in, and the climbs that belong to them.
@MainActor
@Observable
final class AppModel {
    enum Tab: Hashable { case overview, characters, runs, coop, more }

    private(set) var player: PlayerSession?
    /// Looking around with the site's sample climbs, not signed in.
    private(set) var isGuest = false
    var tab: Tab = .overview
    var deleting = false
    /// The top bar's Sign out asks first (the question is shown by RootView).
    var askSignOut = false
    var signInError: String?
    private(set) var signingIn = false

    let runs = RunStore()
    private let steam = SteamSignIn()

    init() {
        AppConfig.seedDebugSession()
        player = SessionStore.load()
    }

    func signIn() async {
        guard !signingIn else { return }
        signingIn = true
        signInError = nil
        defer { signingIn = false }
        do {
            let session = try await steam.signIn()
            SessionStore.save(session)
            if isGuest { runs.reset(); isGuest = false }
            player = session
        } catch .cancelled {
            // The player closed the sheet: nothing to say.
        } catch {
            signInError = "Steam didn't finish signing you in. Try again."
        }
    }

    /// Forget the player on this phone. Other devices stay signed in.
    func signOut() async {
        // As the site does: forget this phone for pings (the queue is left
        // only if no other device can ping you), leave the live roster, and
        // end the session on the server so the token stops working.
        let device = SessionStore.deviceID
        let body: [String: any Sendable] = device.map { ["device": $0] } ?? [:]
        _ = try? await API.raw("POST", "coop/play/signout", body: body)
        _ = try? await API.raw("DELETE", "presence")
        _ = try? await API.raw("DELETE", "me")
        SessionStore.clear()
        runs.reset()
        player = nil
        tab = .overview
    }

    /// Look around with the sample climbs (what the site shows signed out).
    func lookAround() {
        isGuest = true
        tab = .overview
        runs.loadSample()
    }

    /// Back to the sign-in screen from looking around.
    func leaveSample() {
        isGuest = false
        runs.reset()
    }

    /// Delete everything SpireVault keeps about this player (DELETE /account),
    /// then forget them on this phone. Returns a message when it fails.
    func deleteAccount() async -> String? {
        deleting = true
        defer { deleting = false }
        do {
            _ = try await API.raw("DELETE", "account")
        } catch .signedOut {
            // The session had already ended, so the server deleted nothing.
            // Say so instead of looking done: the player signs in and retries.
            sessionEnded()
            return "Your sign-in had ended, so nothing was deleted. Sign in with Steam again, then tap Delete my SpireVault data."
        } catch {
            return "Couldn't reach SpireVault to delete your data. Check your connection and try again."
        }
        SessionStore.clear()
        runs.reset()
        player = nil
        tab = .overview
        return nil
    }

    /// The server said the session ended (401).
    func sessionEnded() {
        SessionStore.clear()
        runs.reset()
        player = nil
    }
}

/// When the player last left the app, for "since your last visit".
enum LastVisit {
    private static let atKey = "visit.lastAt"
    private static let runsKey = "visit.lastRuns"

    static var at: Date? {
        let value = UserDefaults.standard.double(forKey: atKey)
        return value > 0 ? Date(timeIntervalSince1970: value) : nil
    }

    static var runs: Int { UserDefaults.standard.integer(forKey: runsKey) }

    static func stamp(runCount: Int) {
        guard runCount > 0 else { return }
        UserDefaults.standard.set(Date().timeIntervalSince1970, forKey: atKey)
        UserDefaults.standard.set(runCount, forKey: runsKey)
    }
}
