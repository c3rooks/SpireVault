import SwiftUI

/// The header stage, as the site draws it on a phone: a painted scene edge to
/// edge, the page title lettered on it, the last ten climbs as torches on the
/// ledge, and a climber facing the Architect with a line to say.
struct StageView: View {
    let title: String
    let subtitle: String
    let torches: [OverviewModel.Torch]
    let openRuns: () -> Void

    @Environment(AppModel.self) private var app
    @State private var scene = SceneDeck.deal()
    @State private var duel = Duel.roll()

    nonisolated static let height: CGFloat = 244
    nonisolated static let gutter: CGFloat = 16

    var body: some View {
        GeometryReader { geo in
            ZStack(alignment: .topLeading) {
                ScenePlate(scene: scene)
                    .frame(width: geo.size.width, height: Self.height - (Ledge.height - 12))
                DuelView(duel: $duel, width: geo.size.width)
                Ledge()
                    .frame(width: geo.size.width)
                    .offset(y: Self.height - Ledge.height - 10)
                toolbar(width: geo.size.width)
                titleBlock
                    .frame(width: geo.size.width * 0.5, alignment: .leading)
                    .padding(.leading, Self.gutter)
                    .frame(height: Self.height - 74, alignment: .bottom)
                // Posts' feet on the ledge's face (ledge height − 4 up from the
                // bottom), the caption 4pt above the bottom edge (stage.css).
                torchesBlock
                    .frame(width: geo.size.width, height: Self.height - 4, alignment: .bottomLeading)
            }
        }
        .frame(height: Self.height)
        .clipped()
        .overlay(alignment: .bottom) { Rectangle().fill(Theme.page).frame(height: 1) }
        .onAppear { scene = SceneDeck.deal(avoiding: scene.id) }
    }

    // MARK: Pieces

    private func toolbar(width: CGFloat) -> some View {
        HStack(spacing: 10) {
            StatusPill()
            Spacer(minLength: 8)
            StageButton(symbol: "arrow.down.to.line", label: "Export your climbs") {
                if let file = RunExport.csv(app.runs.runs) { Presenter.share([file]) }
            }
            StageButton(symbol: "arrow.clockwise", label: "Check for new climbs", spinning: app.runs.status == .loading) {
                Task { await app.runs.pull() }
            }
        }
        .padding(.horizontal, Self.gutter)
        .padding(.top, 16)
        .frame(width: width)
    }

    private var titleBlock: some View {
        VStack(alignment: .leading, spacing: 8) {
            Text(title)
                .font(Theme.display(38))
                .inkTitle()
                .rotationEffect(.degrees(-2), anchor: .leading)
                .accessibilityAddTraits(.isHeader)
            Text(subtitle)
                .font(Theme.text(15, .semibold))
                .foregroundStyle(Theme.text)
                .shadow(color: Theme.ink.opacity(0.8), radius: 0, x: 1, y: 1)
                .fixedSize(horizontal: false, vertical: true)
        }
    }

    private var torchesBlock: some View {
        Button(action: openRuns) {
            VStack(alignment: .leading, spacing: 7) {
                TorchRow(torches: torches)
                    .padding(.leading, Self.gutter - TorchRow.inset)
                TorchCaption(torches: torches)
                    .padding(.leading, Self.gutter)
            }
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityLabel("Last \(torches.count) runs: \(torches.filter(\.won).count) won, \(torches.filter { !$0.won }.count) lost. Open your runs.")
    }
}

/// "From your Steam copy", with a dot colored by how fresh it is.
private struct StatusPill: View {
    @Environment(AppModel.self) private var app

    var body: some View {
        let fresh = app.runs.lastPulledAt.map { Date().timeIntervalSince($0) < 15 * 60 } ?? false
        let failed: Bool = { if case .failed = app.runs.status { return true } else { return false } }()
        HStack(spacing: 8) {
            Circle()
                .fill(app.isGuest ? Theme.gold : failed ? Theme.loss : fresh ? Theme.win : Theme.gold)
                .frame(width: 8, height: 8)
            Text(app.isGuest ? "Sample climbs" : "From your Steam copy")
                .font(Theme.text(13, .bold))
                .foregroundStyle(Theme.text)
        }
        .padding(.horizontal, 14)
        .frame(height: 30)
        .background(Capsule().fill(Theme.pageDeep.opacity(0.92)))
        .overlay(Capsule().strokeBorder(Theme.ink, lineWidth: Theme.outline))
        .accessibilityElement(children: .combine)
    }
}

/// A square ink button on the stage (the site's toolbar buttons).
private struct StageButton: View {
    let symbol: String
    let label: String
    var spinning = false
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            Image(systemName: symbol)
                .font(.system(size: 15, weight: .bold))
                .foregroundStyle(Theme.text)
                .rotationEffect(.degrees(spinning ? 360 : 0))
                .animation(spinning ? .linear(duration: 0.9).repeatForever(autoreverses: false) : .default, value: spinning)
                .frame(width: 40, height: 40)
        }
        .buttonStyle(InkSquareStyle())
        .accessibilityLabel(label)
    }
}

/// The site's square toolbar button: it sinks into its shadow when pressed.
struct InkSquareStyle: ButtonStyle {
    var fill: Color = Theme.surface1

    func makeBody(configuration: Configuration) -> some View {
        let pressed = configuration.isPressed
        configuration.label
            .inkPanel(fill, radius: Theme.radiusSmall + 2, shadow: pressed ? 1 : 3)
            .offset(x: pressed ? 2 : 0, y: pressed ? 2 : 0)
            .animation(.spring(response: 0.18, dampingFraction: 0.7), value: pressed)
            .sensoryFeedback(.impact(weight: .light), trigger: pressed) { _, down in down }
    }
}

/// The climbs as a file for the share sheet (the site's Export CSV / JSON).
enum RunExport {
    /// The account copy as the server keeps it.
    static func json(_ runs: [Run]) -> URL? {
        let iso = Date.ISO8601FormatStyle()
        let rows: [[String: Any]] = runs.map { run in
            var row: [String: Any] = [
                "id": run.id, "character": run.character, "ascension": run.ascension, "floorReached": run.floorReached,
                "won": run.won, "playTimeSeconds": run.playTimeSeconds, "endedAt": iso.format(run.endedAt),
                "relics": run.relics, "deckAtEnd": run.deckAtEnd, "partySize": run.partySize, "wasAbandoned": run.wasAbandoned,
            ]
            if let started = run.startedAt { row["startedAt"] = iso.format(started) }
            if let seed = run.seed { row["seed"] = seed }
            if let mode = run.gameMode { row["gameMode"] = mode }
            return row
        }
        guard let data = try? JSONSerialization.data(withJSONObject: ["runs": rows], options: [.prettyPrinted]) else { return nil }
        let url = FileManager.default.temporaryDirectory.appendingPathComponent("spirevault-climbs.json")
        return (try? data.write(to: url)) != nil ? url : nil
    }

    static func csv(_ runs: [Run]) -> URL? {
        let iso = Date.ISO8601FormatStyle()
        var lines = ["id,character,ascension,won,floor,play_time_seconds,started_at,ended_at,seed,killed_by,game_mode,party_size,relics"]
        for run in runs {
            let fields: [String] = [
                run.id, run.character, String(run.ascension), run.won ? "true" : "false", String(run.floorReached),
                String(run.playTimeSeconds), run.startedAt.map { iso.format($0) } ?? "", iso.format(run.endedAt),
                run.seed ?? "", run.killedBy ?? "", run.gameMode ?? "", String(run.partySize), run.relics.joined(separator: " "),
            ]
            lines.append(fields.map { field in
                field.contains(",") || field.contains("\"") ? "\"\(field.replacingOccurrences(of: "\"", with: "\"\""))\"" : field
            }.joined(separator: ","))
        }
        let url = FileManager.default.temporaryDirectory.appendingPathComponent("spirevault-climbs.csv")
        do {
            try lines.joined(separator: "\n").write(to: url, atomically: true, encoding: .utf8)
            return url
        } catch {
            return nil
        }
    }
}
