import Foundation
import Observation

/// The signed-in player's climbs on this phone.
///
/// It shows the last copy it saved at once, then asks the account copy for
/// anything new: on launch, whenever the app comes back to the front (at most
/// every 2 minutes), every 5 minutes while it stays open, and on pull to
/// refresh. Same rhythm as the site (`Web/lib/sync-bridge.js`), so a climb
/// finished on the computer is here when the phone comes out of the pocket.
@MainActor
@Observable
final class RunStore {
    enum Status: Equatable {
        case idle
        case loading
        case loaded
        case failed(API.Failure)
    }

    private(set) var runs: [Run] = []
    private(set) var status: Status = .idle
    private(set) var lastPulledAt: Date?
    /// Climbs that arrived in the last pull, for the "new climbs" notice.
    private(set) var arrived = 0

    private var owner: String?
    private var pulling = false

    static let returnGap: TimeInterval = 2 * 60
    static let openEvery: TimeInterval = 5 * 60

    /// Shows the saved copy for this player, then pulls.
    func start(for steamID: String) async {
        if owner != steamID {
            owner = steamID
            runs = RunCache.load(for: steamID)
            lastPulledAt = nil
        }
        await pull()
    }

    /// Pull if the last one was long enough ago.
    func pullIfDue(after gap: TimeInterval) async {
        if let last = lastPulledAt, Date().timeIntervalSince(last) < gap { return }
        await pull()
    }

    /// Ask the account copy now.
    func pull() async {
        guard let owner, !pulling else { return }
        pulling = true
        defer { pulling = false }
        if runs.isEmpty { status = .loading }
        do {
            let data = try await API.raw("GET", "runs")
            let copy = try JSONDecoder().decode(RunCopy.self, from: data)
            let known = Set(runs.map(\.id))
            let sorted = copy.runs.sorted { $0.endedAt > $1.endedAt }
            arrived = known.isEmpty ? 0 : sorted.filter { !known.contains($0.id) }.count
            runs = sorted
            lastPulledAt = Date()
            status = .loaded
            RunCache.save(data, for: owner)
        } catch let failure as API.Failure {
            lastPulledAt = Date()
            status = runs.isEmpty ? .failed(failure) : .loaded
        } catch {
            lastPulledAt = Date()
            status = runs.isEmpty ? .failed(.unreadable) : .loaded
        }
    }

    func acknowledgeArrivals() { arrived = 0 }

    /// The site's 73 sample climbs, moved so the newest ended two hours ago.
    func loadSample() {
        owner = nil
        let sample = RunCache.sample()
        runs = sample
        status = .loaded
        lastPulledAt = Date()
        arrived = 0
    }

    /// Forget the saved copy on this phone and download it again.
    func clearAndReload() async {
        guard let owner else { return }
        RunCache.remove(for: owner)
        runs = []
        lastPulledAt = nil
        await pull()
    }

    /// Signed out: forget this player's climbs on the phone.
    func reset() {
        if let owner { RunCache.remove(for: owner) }
        owner = nil
        runs = []
        status = .idle
        lastPulledAt = nil
        arrived = 0
    }
}

/// The last account copy, saved as the server sent it, one file per player.
enum RunCache {
    private static func url(for steamID: String) -> URL? {
        let safe = steamID.filter { $0.isLetter || $0.isNumber || $0 == "-" }
        guard !safe.isEmpty,
              let base = try? FileManager.default.url(for: .applicationSupportDirectory, in: .userDomainMask, appropriateFor: nil, create: true)
        else { return nil }
        return base.appendingPathComponent("runs-\(safe).json")
    }

    static func load(for steamID: String) -> [Run] {
        guard let url = url(for: steamID), let data = try? Data(contentsOf: url),
              let copy = try? JSONDecoder().decode(RunCopy.self, from: data)
        else { return [] }
        return copy.runs.sorted { $0.endedAt > $1.endedAt }
    }

    static func save(_ data: Data, for steamID: String) {
        guard let url = url(for: steamID) else { return }
        try? data.write(to: url, options: [.atomic, .completeFileProtectionUntilFirstUserAuthentication])
    }

    /// Resources/sample-runs.json (exported from Web/lib/demo-runs.js),
    /// shifted so the climbs look recent.
    static func sample(now: Date = Date()) -> [Run] {
        guard let url = Bundle.main.url(forResource: "sample-runs", withExtension: "json"),
              let data = try? Data(contentsOf: url),
              let copy = try? JSONDecoder().decode(RunCopy.self, from: data),
              let newest = copy.runs.map(\.endedAt).max()
        else { return [] }
        let shift = now.addingTimeInterval(-2 * 3600).timeIntervalSince(newest)
        return copy.runs.map { $0.shifted(by: shift) }.sorted { $0.endedAt > $1.endedAt }
    }

    static func remove(for steamID: String) {
        guard let url = url(for: steamID) else { return }
        try? FileManager.default.removeItem(at: url)
    }
}
