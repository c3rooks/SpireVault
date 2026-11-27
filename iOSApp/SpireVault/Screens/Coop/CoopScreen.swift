import SwiftUI

/// The Co-op tab: the Play card in whatever state the server says, the
/// "Right now" room with its seats, how co-op works, and Bring someone.
struct CoopScreen: View {
    @Environment(AppModel.self) private var app
    @Environment(\.scenePhase) private var phase
    @State private var coop = CoopStore()

    var body: some View {
        TabPage(title: "Co-op", subtitle: "", header: .none) {
            if app.isGuest {
                LockedPanel(eyebrow: "Co-op · signed-in players", title: "Sign in to play co-op",
                            text: "Tap Play and get matched with another player for a co-op run. Add each other on Steam and climb together.")
            } else {
                VStack(spacing: 24) {
                    PlayCard(coop: coop)
                    if coop.view?.state != .inGame {
                        InvitePanel(coop: coop)
                    }
                }
            }
        }
        .onAppear { if !app.isGuest { coop.visible = true; coop.start() } }
        .onDisappear { coop.stop() }
        .onChange(of: phase) { _, now in
            coop.visible = now == .active
            if now == .active { Task { await coop.refresh() } }
        }
        .overlay(alignment: .bottom) { ToastView(text: Binding(get: { coop.toast }, set: { coop.toast = $0 })) }
        .sensoryFeedback(.success, trigger: coop.matchedTick)
    }
}

/// The co-op card, chosen by the server's state (coop-play.js cardHtml).
struct PlayCard: View {
    @Bindable var coop: CoopStore

    var body: some View {
        VStack(alignment: .leading, spacing: 18) {
            if let error = coop.loadError, coop.view == nil {
                Text("Co-op is unreachable").font(Theme.display(30)).inkTitle()
                Text(error).font(Theme.text(15)).foregroundStyle(Theme.text2)
                Button { Task { await coop.refresh() } } label: { Text("Try again").frame(maxWidth: .infinity) }
                    .buttonStyle(InkButtonStyle())
            } else if let view = coop.view {
                switch view.state {
                case .idle: IdleCard(coop: coop, view: view)
                case .searching: SearchingCard(coop: coop, view: view)
                case .matched: PartyCard(coop: coop, view: view)
                case .inGame: InGameCard(coop: coop, view: view)
                }
            } else {
                HStack(spacing: 12) {
                    ProgressView().tint(Theme.gold)
                    Text("Checking who's around…").font(Theme.text(15, .medium)).foregroundStyle(Theme.text2)
                }
                .frame(maxWidth: .infinity, minHeight: 120)
            }
        }
        .padding(20)
        .frame(maxWidth: .infinity, alignment: .leading)
        .inkPanel()
        .animation(.spring(response: 0.4, dampingFraction: 0.85), value: coop.view?.state)
    }
}

// MARK: - Idle

private struct IdleCard: View {
    @Bindable var coop: CoopStore
    let view: PlayView

    var body: some View {
        Eyebrow(text: "Co-op · Slay the Spire 2")
        CardTitle(text: "Play co-op")
        LiveLine(looking: view.looking(on: coop.branch), playing: view.playingCount ?? 0)
        Label2(text: "Your climber")
        ClimberGrid(selection: $coop.character, beta: coop.branch == "beta")
        Label2(text: "Game version")
        BranchPicker(branch: $coop.branch)
        Button { Task { await coop.play() } } label: {
            HStack(spacing: 14) {
                Image(systemName: "play.fill").font(.system(size: 20, weight: .black))
                Text("Play").font(Theme.display(32))
            }
            .frame(maxWidth: .infinity, minHeight: 64)
        }
        .buttonStyle(InkButtonStyle())
        .disabled(coop.busy)
        PingArea(coop: coop)
        RightNowScene(view: view, coop: coop)
        HowTo()
    }
}

/// "N players are looking right now…"
private struct LiveLine: View {
    let looking: Int
    let playing: Int

    var body: some View {
        let text: String = {
            if looking > 0 { return "\(looking == 1 ? "1 player is" : "\(looking) players are") looking right now. Tap Play to team up." }
            let tail = playing > 0 ? " \(playing == 1 ? "1 player is" : "\(playing) players are") in a party right now." : ""
            return "Nobody's looking yet. Tap Play and you'll be matched with the next person who does.\(tail)"
        }()
        HStack(alignment: .firstTextBaseline, spacing: 10) {
            LiveDot(on: looking > 0)
            Text(text).font(Theme.text(15)).foregroundStyle(Theme.text2).fixedSize(horizontal: false, vertical: true)
        }
    }
}

struct LiveDot: View {
    let on: Bool
    @State private var pulse = false

    var body: some View {
        Circle()
            .fill(on ? Theme.win : Theme.text3)
            .frame(width: 10, height: 10)
            .overlay(Circle().stroke(Theme.win.opacity(on && pulse ? 0 : 0.6), lineWidth: 6).scaleEffect(on && pulse ? 2.2 : 1))
            .onAppear { withAnimation(.easeOut(duration: 1.4).repeatForever(autoreverses: false)) { pulse = true } }
            .accessibilityHidden(true)
    }
}

private struct CardTitle: View {
    let text: String
    var body: some View {
        Text(text).font(Theme.display(34)).inkTitle().rotationEffect(.degrees(-2), anchor: .leading).accessibilityAddTraits(.isHeader)
    }
}

private struct Label2: View {
    let text: String
    var body: some View { Text(text).font(Theme.text(14, .bold)).foregroundStyle(Theme.text2) }
}

/// "Any" and the climbers, three across (The Fool only on Beta).
private struct ClimberGrid: View {
    @Binding var selection: String?
    let beta: Bool

    var body: some View {
        let keys: [String?] = [nil] + Names.roster.filter { beta || $0 != "fool" }.map(Optional.some)
        LazyVGrid(columns: Array(repeating: GridItem(.flexible(), spacing: 10), count: 3), spacing: 10) {
            ForEach(keys, id: \.self) { key in
                let chosen = selection == key
                Button { selection = key } label: {
                    VStack(spacing: 6) {
                        Group {
                            if let key {
                                ArtImage([Names.figure(key)])
                            } else {
                                RoundedRectangle(cornerRadius: 18, style: .continuous)
                                    .stroke(Theme.onPaper2, style: StrokeStyle(lineWidth: 2, dash: [5, 4]))
                                    .frame(width: 34, height: 46)
                                    .overlay(Text("?").font(Theme.heading(18)).foregroundStyle(Theme.onPaper2))
                            }
                        }
                        .frame(height: 50)
                        Text(key.map(Names.character) ?? "Any")
                            .font(Theme.text(13, chosen ? .heavy : .semibold))
                            .foregroundStyle(chosen ? Theme.onPaper : Theme.text2)
                            .lineLimit(1).minimumScaleFactor(0.8)
                    }
                    .frame(maxWidth: .infinity, minHeight: 92)
                    .background(RoundedRectangle(cornerRadius: Theme.radius, style: .continuous).fill(chosen ? Theme.paper : Theme.surface2))
                    .overlay(RoundedRectangle(cornerRadius: Theme.radius, style: .continuous).strokeBorder(chosen ? Theme.ink : Theme.line, lineWidth: Theme.outline))
                    // The hard shadow under the tile only, never under its words.
                    .background(RoundedRectangle(cornerRadius: Theme.radius, style: .continuous).fill(chosen ? Theme.ink : .clear).offset(x: 3, y: 3))
                }
                .buttonStyle(.plain)
                .accessibilityLabel(key.map(Names.character) ?? "Any climber")
                .accessibilityAddTraits(chosen ? .isSelected : [])
            }
        }
        .sensoryFeedback(.selection, trigger: selection)
    }
}

/// Stable / Beta branch, as one pill.
private struct BranchPicker: View {
    @Binding var branch: String

    var body: some View {
        HStack(spacing: 4) {
            option("stable", "Stable")
            option("beta", "Beta branch")
        }
        .padding(4)
        .background(Capsule().fill(Theme.pageDeep))
        .overlay(Capsule().strokeBorder(Theme.ink, lineWidth: Theme.outline))
        .sensoryFeedback(.selection, trigger: branch)
    }

    private func option(_ value: String, _ label: String) -> some View {
        Button { branch = value } label: {
            Text(label)
                .font(Theme.text(15, .heavy))
                .foregroundStyle(branch == value ? Theme.onPaper : Theme.text2)
                .padding(.horizontal, 18)
                .frame(height: 40)
                .background(Capsule().fill(branch == value ? Theme.paper : .clear))
        }
        .buttonStyle(.plain)
        .accessibilityAddTraits(branch == value ? .isSelected : [])
    }
}

/// Tap Play · Add each other on Steam · Play together in STS2.
private struct HowTo: View {
    var body: some View {
        VStack(spacing: 10) {
            ForEach(Array(["Tap Play", "Add each other on Steam", "Play together in STS2"].enumerated()), id: \.offset) { index, step in
                HStack(spacing: 14) {
                    Text("\(index + 1)")
                        .font(Theme.heading(15)).foregroundStyle(Theme.onPaper)
                        .frame(width: 28, height: 28)
                        .background(Circle().fill(Theme.paper))
                        .overlay(Circle().strokeBorder(Theme.ink, lineWidth: Theme.outline))
                    Text(step).font(Theme.text(15, .semibold)).foregroundStyle(Theme.text)
                    Spacer()
                }
                .padding(.horizontal, 14)
                .frame(height: 54)
                .background(RoundedRectangle(cornerRadius: Theme.radius, style: .continuous).fill(Theme.surface2))
                .overlay(RoundedRectangle(cornerRadius: Theme.radius, style: .continuous).strokeBorder(Theme.line, lineWidth: 1.5))
            }
        }
        .accessibilityElement(children: .combine)
        .accessibilityLabel("How co-op works: 1, Tap Play. 2, Add each other on Steam. 3, Play together in STS2.")
    }
}

/// A short note that slides up from the bottom and fades.
struct ToastView: View {
    @Binding var text: String?

    var body: some View {
        if let text {
            Text(text)
                .font(Theme.text(14, .semibold))
                .foregroundStyle(Theme.text)
                .multilineTextAlignment(.center)
                .padding(.horizontal, 16).padding(.vertical, 12)
                .inkPanel(Theme.surface2, radius: Theme.radius, shadow: 3)
                .padding(.horizontal, 24)
                .padding(.bottom, 96)
                .transition(.move(edge: .bottom).combined(with: .opacity))
                .task(id: text) {
                    try? await Task.sleep(for: .seconds(3.2))
                    withAnimation { self.text = nil }
                }
                .accessibilityAddTraits(.updatesFrequently)
        }
    }
}
