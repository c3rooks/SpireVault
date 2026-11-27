import AudioToolbox
import Foundation
import Observation
import UIKit

/// What the Worker says about the player's co-op (Backend/src/coop-play-core.ts `viewFor`).
struct PlayView: Decodable, Sendable, Equatable {
    enum State: String, Decodable, Sendable { case idle, searching, matched, inGame = "in_game" }

    struct Ticket: Decodable, Sendable, Equatable {
        let createdAt: Double
        let character: String?
        let branch: String
        let push: Bool?
        let stayMs: Double?
    }

    struct Member: Decodable, Sendable, Equatable, Identifiable {
        let sid: String
        let name: String
        let avatar: String?
        let character: String?
        let isHost: Bool
        let isYou: Bool
        let steamAdded: Bool?
        let status: String?
        let coming: Bool?
        var id: String { sid }
    }

    struct Match: Decodable, Sendable, Equatable {
        let matchId: String
        let branch: String
        let youAreHost: Bool
        let hostSid: String?
        let hostHosting: Bool?
        let locked: Bool?
        let seatsLeft: Int?
        let members: [Member]
    }

    let state: State
    let lookingCount: Int?
    let playingCount: Int?
    let lookingByBranch: [String: Int]?
    let ticket: Ticket?
    let notice: String?
    let match: Match?

    func looking(on branch: String) -> Int { lookingByBranch?[branch] ?? 0 }
}

/// A device that gets the player's pings.
struct CoopDevice: Decodable, Sendable, Identifiable, Equatable {
    let id: String
    let kind: String
    let label: String
}

/// Co-op Play on this phone: the server's view, the player's choices, the
/// pings, polled at the site's cadence (Web/lib/coop-play.js).
@MainActor
@Observable
final class CoopStore {
    private(set) var view: PlayView?
    private(set) var loadError: String?
    private(set) var busy = false
    var toast: String?
    private(set) var devices: [CoopDevice] = []
    /// Some device of the player's gets pings (the server's `pushOn`).
    private(set) var pingsOnAccount = false
    private(set) var aroundInGame = 0
    private(set) var matchedTick = 0

    var character: String? { didSet { savePrefs() } }
    var branch: String = "stable" { didSet { if branch == "stable", character == "fool" { character = nil }; savePrefs() } }
    var stay: Int = 60 { didSet { savePrefs() } }

    var visible = true
    private var polling: Task<Void, Never>?

    /// This phone gets pings when it has a device id and the account says pings are on.
    var pingsHere: Bool { SessionStore.deviceID != nil && pingsOnAccount }

    static let stayChoices = [30, 60, 120]

    init() {
        let prefs = UserDefaults.standard.dictionary(forKey: "coop.prefs") ?? [:]
        character = prefs["character"] as? String
        branch = (prefs["branch"] as? String) == "beta" ? "beta" : "stable"
        stay = Self.stayChoices.contains(prefs["stay"] as? Int ?? 0) ? (prefs["stay"] as? Int ?? 60) : 60
    }

    private func savePrefs() {
        var prefs: [String: Any] = ["branch": branch, "stay": stay]
        if let character { prefs["character"] = character }
        UserDefaults.standard.set(prefs, forKey: "coop.prefs")
    }

    // MARK: Polling (searching/matched 5 s, hidden 20 s; in game 60 s; idle 20 s while shown)

    func start() {
        polling?.cancel()
        polling = Task { [weak self] in
            await self?.refresh()
            while !Task.isCancelled {
                guard let self else { return }
                try? await Task.sleep(for: .seconds(self.interval))
                if Task.isCancelled { return }
                await self.refresh()
            }
        }
        Task { await loadAround() }
    }

    func stop() { polling?.cancel() }

    private var interval: Double {
        switch view?.state {
        case .searching?, .matched?: return visible ? 5 : 20
        case .inGame?: return 60
        default: return 20
        }
    }

    // MARK: Requests

    func refresh() async {
        await send("GET", "coop/play?visible=\(visible ? 1 : 0)")
    }

    func play() async {
        busy = true
        defer { busy = false }
        var body: [String: any Sendable] = ["branch": branch, "push": pingsOnAccount, "stay": stay]
        if let character { body["character"] = character }
        await send("POST", "coop/play", body: body)
    }

    func stopLooking() async { await send("DELETE", "coop/play") }

    /// steam_add, hosting, in_game, leave.
    func act(_ action: String) async { await send("POST", "coop/play/action", body: ["action": action]) }

    private struct Extra: Decodable { let pushOn: Bool?; let error: String? }

    private func send(_ method: String, _ path: String, body: [String: any Sendable]? = nil) async {
        let before = view?.state
        do {
            let data = try await API.raw(method, path, body: body)
            let next = try JSONDecoder().decode(PlayView.self, from: data)
            if let extra = try? JSONDecoder().decode(Extra.self, from: data), let on = extra.pushOn, on != pingsOnAccount {
                pingsOnAccount = on
                await loadDevices()
            }
            loadError = nil
            view = next
            if before == .searching && next.state == .matched { partyFound(next) }
        } catch let failure as API.Failure {
            switch failure {
            case .signedOut:
                view = nil
                loadError = "Your Steam sign-in expired. Sign in again to play co-op."
            case .server(429, _):
                toast = "Easy there. Give it a few seconds and try again."
            default:
                if view == nil { loadError = "We couldn't reach the co-op server. Check your connection and try again." }
            }
        } catch {
            if view == nil { loadError = "We couldn't reach the co-op server. Check your connection and try again." }
        }
    }

    /// The searching → matched edge: a chime, a buzz and a note.
    private func partyFound(_ next: PlayView) {
        matchedTick += 1
        AudioServicesPlaySystemSound(1016)
        UINotificationFeedbackGenerator().notificationOccurred(.success)
        let others = next.match?.members.filter { !$0.isYou }.map(\.name) ?? []
        toast = others.isEmpty ? "Party found: Your party is ready." : "Party found: \(CoopText.names(others)) \(others.count == 1 ? "is" : "are") ready to climb."
    }

    // MARK: Pings

    func setPings(_ on: Bool) async {
        if on {
            let result = await PushRegistrar.shared.enable(branch: branch, looking: true)
            if result.ok {
                pingsOnAccount = true
                toast = "Pings are on. We'll tell you when someone's looking or you're matched."
            } else {
                toast = result.message ?? "Couldn't turn pings on. Try again in a moment."
            }
        } else {
            let result = await PushRegistrar.shared.disable()
            if let pushOn = result.pushOn { pingsOnAccount = pushOn }
        }
        await refresh()
        await loadDevices()
    }

    private struct DevicesReply: Decodable { let devices: [CoopDevice] }

    func loadDevices() async {
        guard pingsOnAccount else { devices = []; return }
        if let reply: DevicesReply = try? await API.call("GET", "coop/play/devices") { devices = reply.devices }
    }

    func remove(_ device: CoopDevice) async {
        if device.id == SessionStore.deviceID { await setPings(false); return }
        do {
            let data = try await API.raw("DELETE", "coop/play/devices/\(device.id)")
            if let extra = try? JSONDecoder().decode(Extra.self, from: data), let on = extra.pushOn { pingsOnAccount = on }
        } catch {
            toast = "Couldn't remove that device. Try again in a moment."
        }
        await loadDevices()
    }

    // MARK: Who is in the game right now (the roster the site polls)

    private struct RosterEntry: Decodable { let steamID: String?; let inSTS2: Bool? }

    func loadAround() async {
        guard let rows: [RosterEntry] = try? await API.call("GET", "presence/roster") else { return }
        let mine = SessionStore.load()?.steamID
        aroundInGame = rows.filter { $0.inSTS2 == true && $0.steamID != mine }.count
    }
}

/// Wording shared by the co-op cards.
enum CoopText {
    /// "a", "a and b", "a, b and c".
    static func names(_ list: [String]) -> String {
        switch list.count {
        case 0: return ""
        case 1: return list[0]
        default: return list.dropLast().joined(separator: ", ") + " and " + (list.last ?? "")
        }
    }

    static func branchLabel(_ branch: String) -> String { branch == "beta" ? "Beta branch" : "Stable" }

    static func climber(_ key: String?) -> String { key.map(Names.character) ?? "Any climber" }

    static func stayWords(_ ms: Double?) -> String {
        switch Int((ms ?? 3_600_000) / 60_000) {
        case 30: return "30 minutes"
        case 120: return "two hours"
        default: return "an hour"
        }
    }

    static func notice(_ code: String?) -> String? {
        switch code {
        case "partner_left": return "Your partner left before the run started. You're back in line at your old spot."
        case "host_changed": return "The host left. The player who waited longest is the new host."
        case "expired": return "You were away too long, so you left the line."
        default: return nil
        }
    }

    /// The Discord post (Web/lib/coop-play-share.js).
    static func post(view: PlayView?, me: String, character: String?, branch: String) -> String {
        let url = "https://app.spirevault.app/coop?branch=\(branch)"
        let version = branch == "beta" ? "Beta branch" : "Stable version"
        let safeMe = String(me.filter { !"@*_`~|<>[]()#\n".contains($0) }.prefix(40))
        switch view?.state {
        case .searching?:
            return "**Slay the Spire 2 co-op** · looking for a partner right now\n\(safeMe) is waiting · \(climber(character)) · \(version) · 3 seats open\nTap Play to team up: \(url)"
        case .matched?:
            let members = view?.match?.members ?? []
            let seats = view?.match?.seatsLeft ?? 0
            let who = members.map { m in m.character.map { "\(m.name) (\(Names.character($0)))" } ?? m.name }
            return "**Slay the Spire 2 co-op** · \(seats) seat\(seats == 1 ? "" : "s") open\n\(names(who)) \(members.count == 1 ? "is" : "are") gathering a party · \(version)\nTap Play to join before the run starts: \(url)"
        default:
            return "**Slay the Spire 2 co-op** · who's up for a run?\n\(safeMe) wants to climb · \(climber(character)) · \(version) · up to 4 in a party\nTap Play to get matched: \(url)"
        }
    }
}
