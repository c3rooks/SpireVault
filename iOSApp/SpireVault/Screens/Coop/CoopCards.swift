import SwiftUI

// MARK: - Searching

struct SearchingCard: View {
    @Bindable var coop: CoopStore
    let view: PlayView
    @Environment(AppModel.self) private var app

    var body: some View {
        let ticket = view.ticket
        let pinged = ticket?.push == true
        let others = max(0, view.looking(on: ticket?.branch ?? coop.branch) - 1)
        if let notice = CoopText.notice(view.notice) { NoticeLine(text: notice) }
        Eyebrow(text: "\(CoopText.climber(ticket?.character)) · \(CoopText.branchLabel(ticket?.branch ?? coop.branch))")
        Text("Looking for a partner…").font(Theme.display(32)).inkTitle().rotationEffect(.degrees(-2), anchor: .leading)
        HStack(spacing: 14) {
            LiveDot(on: true)
            TimelineView(.periodic(from: .now, by: 1)) { context in
                let seconds = max(0, Int(context.date.timeIntervalSince1970 - (ticket?.createdAt ?? 0) / 1000))
                Text(String(format: "%d:%02d", seconds / 60, seconds % 60))
                    .font(Theme.display(44)).foregroundStyle(Theme.text).monospacedDigit()
                    .accessibilityLabel("Time waiting \(seconds / 60) minutes \(seconds % 60) seconds")
            }
        }
        Text(pinged
             ? "We'll ping \(coop.pingsHere ? "you" : "your other devices") the moment someone joins. You can close the app: we keep looking for \(CoopText.stayWords(ticket?.stayMs)) after you leave it."
             : "Keep the app open. You'll hear a chime when someone joins.")
            .font(Theme.text(15)).foregroundStyle(Theme.text2).fixedSize(horizontal: false, vertical: true)
        if others > 0 {
            Text("\(others == 1 ? "1 other player is" : "\(others) other players are") waiting too.")
                .font(Theme.text(14, .semibold)).foregroundStyle(Theme.text)
        }
        DiscordShare(text: CoopText.post(view: view, me: app.player?.persona ?? "A player", character: ticket?.character, branch: ticket?.branch ?? coop.branch))
        HStack(spacing: 10) {
            if !pinged {
                Button { Task { await coop.setPings(true) } } label: {
                    Label("Ping me instead", systemImage: "bell").font(Theme.text(15, .heavy)).foregroundStyle(Theme.onPaper)
                        .padding(.horizontal, 14).frame(height: 46)
                }
                .buttonStyle(InkSquareStyle(fill: Theme.paper))
            }
            Button { Task { await coop.stopLooking() } } label: {
                Text("Stop looking").font(Theme.text(15, .heavy)).foregroundStyle(Theme.text)
                    .padding(.horizontal, 16).frame(height: 46)
                    .overlay(RoundedRectangle(cornerRadius: Theme.radius, style: .continuous).strokeBorder(Theme.line, lineWidth: 2))
            }
            .buttonStyle(.plain)
        }
        RightNowScene(view: view, coop: coop)
    }
}

// MARK: - Party

struct PartyCard: View {
    @Bindable var coop: CoopStore
    let view: PlayView
    @Environment(AppModel.self) private var app
    @Environment(\.openURL) private var openURL

    var body: some View {
        let match = view.match
        let members = match?.members ?? []
        let you = members.first(where: \.isYou)
        let host = members.first(where: \.isHost)
        let isHost = match?.youAreHost == true
        let seats = match?.locked == true ? 0 : (match?.seatsLeft ?? 0)
        let coming = members.filter { !$0.isYou && $0.coming == true }.map(\.name)
        if let notice = CoopText.notice(view.notice) { NoticeLine(text: notice) }
        Eyebrow(text: "Party found · \(CoopText.branchLabel(match?.branch ?? coop.branch))")
        Text("You're in a party").font(Theme.display(32)).inkTitle().rotationEffect(.degrees(-2), anchor: .leading)
        Text(seats > 0 ? "Up to \(seats) more can join until the host starts the run." : "The party is full.")
            .font(Theme.text(15)).foregroundStyle(Theme.text2)
        if !coming.isEmpty {
            Text("\(CoopText.names(coming)) \(coming.count == 1 ? "is" : "are") on the way.")
                .font(Theme.text(15, .heavy)).foregroundStyle(Theme.win)
        }
        RightNowScene(view: view, coop: coop)
        if seats > 0 {
            DiscordShare(text: CoopText.post(view: view, me: app.player?.persona ?? "A player", character: you?.character, branch: match?.branch ?? coop.branch))
        }
        Step(number: 1, title: "Add each other on Steam", done: you?.steamAdded == true) {
            Text("STS2 only lets Steam friends join. \(isHost ? "Add each player below; they'll add you too." : "Add the host; they'll add you too.") When you both press Add, you become friends.")
            ForEach(isHost ? members.filter { !$0.isYou } : [host].compactMap { $0 }) { member in
                Button {
                    if member.sid.count == 17, member.sid.allSatisfy(\.isNumber), let url = URL(string: "https://steamcommunity.com/profiles/\(member.sid)") {
                        openURL(url)
                    } else {
                        coop.toast = "That's a sandbox player with no real Steam profile."
                    }
                    Task { await coop.act("steam_add") }
                } label: {
                    HStack(spacing: 8) {
                        if you?.steamAdded == true { Image(systemName: "checkmark").font(.system(size: 13, weight: .black)) }
                        Text("Add \(member.name)").font(Theme.text(15, .heavy))
                    }
                    .foregroundStyle(Theme.ink).padding(.horizontal, 16).frame(height: 44)
                }
                .buttonStyle(InkSquareStyle(fill: Theme.paper))
            }
        }
        Step(number: 2, title: isHost ? "Host the game" : "Join the host", done: match?.hostHosting == true) {
            Text(isHost
                 ? "Open STS2, choose Multiplayer, then Host. Tap the button below once you're on character select."
                 : "Open STS2, choose Multiplayer, then Join, and pick \(host?.name ?? "the host").")
            if isHost, match?.hostHosting != true {
                Button { Task { await coop.act("hosting") } } label: {
                    Text("I'm hosting").font(Theme.text(15, .heavy)).foregroundStyle(Theme.ink).padding(.horizontal, 16).frame(height: 44)
                }
                .buttonStyle(InkSquareStyle(fill: Theme.paper))
            } else if !isHost {
                Text(match?.hostHosting == true ? "✓ \(host?.name ?? "The host") is hosting now. Refresh the Join list." : "Waiting for \(host?.name ?? "the host") to host…")
                    .font(Theme.text(14, .heavy)).foregroundStyle(match?.hostHosting == true ? Theme.win : Theme.text2)
            }
        }
        Step(number: 3, title: "Start the run", done: false) {
            Text(isHost ? "Once everyone's in your lobby, start the run and tap We're in." : "Tap We're in once you're in the host's lobby.")
            Button { Task { await coop.act("in_game") } } label: {
                Text("We're in").font(Theme.text(16, .heavy)).frame(maxWidth: .infinity)
            }
            .buttonStyle(InkButtonStyle())
        }
        DisclosureGroup {
            Text("Open Steam and accept the friend request (or send one back), then go back to Multiplayer → Join and refresh once the host is on character select. Both of you need to be on the same game version.")
                .font(Theme.text(14)).foregroundStyle(Theme.text2).padding(.top, 8)
        } label: {
            Text("STS2 says \"No friends currently playing multiplayer\"?").font(Theme.text(14, .bold)).foregroundStyle(Theme.text)
        }
        .tint(Theme.text2)
        Button { Task { await coop.act("leave") } } label: {
            Text("Leave party").font(Theme.text(15, .heavy)).foregroundStyle(Theme.loss).frame(maxWidth: .infinity, minHeight: 44)
        }
        .buttonStyle(.plain)
    }
}

private struct Step<Body: View>: View {
    let number: Int
    let title: String
    let done: Bool
    @ViewBuilder let content: () -> Body

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack(spacing: 12) {
                Group {
                    if done { Image(systemName: "checkmark").font(.system(size: 13, weight: .black)) } else { Text("\(number)").font(Theme.heading(15)) }
                }
                .foregroundStyle(Theme.onPaper)
                .frame(width: 28, height: 28)
                .background(Circle().fill(done ? Theme.win : Theme.paper))
                .overlay(Circle().strokeBorder(Theme.ink, lineWidth: Theme.outline))
                Text(title).font(Theme.heading(19)).foregroundStyle(Theme.text)
            }
            content().font(Theme.text(14)).foregroundStyle(Theme.text2)
        }
        .padding(14)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(RoundedRectangle(cornerRadius: Theme.radius, style: .continuous).fill(Theme.surface2))
        .overlay(RoundedRectangle(cornerRadius: Theme.radius, style: .continuous).strokeBorder(Theme.line, lineWidth: 1.5))
    }
}

// MARK: - In game

struct InGameCard: View {
    @Bindable var coop: CoopStore
    let view: PlayView

    var body: some View {
        let others = view.match?.members.filter { !$0.isYou }.map(\.name) ?? []
        Eyebrow(text: "In the Spire")
        Text("Have a good climb").font(Theme.display(32)).inkTitle().rotationEffect(.degrees(-2), anchor: .leading)
        Text("You're playing with \(others.isEmpty ? "your party" : others.joined(separator: ", ")).")
            .font(Theme.text(15)).foregroundStyle(Theme.text2)
        Button { Task { await coop.act("leave") } } label: { Text("Done, back to co-op").frame(maxWidth: .infinity) }
            .buttonStyle(InkButtonStyle())
    }
}

private struct NoticeLine: View {
    let text: String
    var body: some View {
        Text(text)
            .font(Theme.text(14, .semibold)).foregroundStyle(Theme.onPaper)
            .padding(12)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(RoundedRectangle(cornerRadius: Theme.radius, style: .continuous).fill(Theme.gold))
    }
}

// MARK: - Pings

struct PingArea: View {
    @Bindable var coop: CoopStore
    @State private var devicesOpen = false

    var body: some View {
        VStack(alignment: .leading, spacing: 14) {
            Toggle(isOn: Binding(get: { coop.pingsHere }, set: { on in Task { await coop.setPings(on) } })) {
                HStack(alignment: .top, spacing: 10) {
                    Image(systemName: "bell").font(.system(size: 16, weight: .bold)).foregroundStyle(Theme.text2)
                    Text("Ping me when someone's looking or I'm matched, even with the app closed")
                        .font(Theme.text(14, .medium)).foregroundStyle(Theme.text2)
                        .fixedSize(horizontal: false, vertical: true)
                }
            }
            .toggleStyle(InkSwitch())
            if coop.pingsOnAccount {
                Label2Small(text: "If you step away, keep looking for")
                HStack(spacing: 6) {
                    ForEach(CoopStore.stayChoices, id: \.self) { minutes in
                        Button { coop.stay = minutes } label: {
                            Text(minutes == 30 ? "30 min" : minutes == 60 ? "1 hour" : "2 hours")
                                .font(Theme.text(14, .heavy))
                                .foregroundStyle(coop.stay == minutes ? Theme.onPaper : Theme.text2)
                                .padding(.horizontal, 14).frame(height: 36)
                                .background(Capsule().fill(coop.stay == minutes ? Theme.paper : Theme.pageDeep))
                        }
                        .buttonStyle(.plain)
                    }
                }
                if !coop.devices.isEmpty {
                    DisclosureGroup(isExpanded: $devicesOpen) {
                        VStack(alignment: .leading, spacing: 10) {
                            ForEach(coop.devices) { device in
                                HStack(spacing: 10) {
                                    Text(device.label).font(Theme.text(14, .semibold)).foregroundStyle(Theme.text)
                                    if device.id == SessionStore.deviceID {
                                        Text("This phone").font(Theme.text(11, .heavy)).foregroundStyle(Theme.onPaper)
                                            .padding(.horizontal, 8).frame(height: 20).background(Capsule().fill(Theme.gold))
                                    }
                                    Spacer()
                                    Button("Remove") { Task { await coop.remove(device) } }
                                        .font(Theme.text(13, .heavy)).foregroundStyle(Theme.loss)
                                }
                            }
                            Text("Turn pings on in SpireVault on your phone or another computer and it joins this list.")
                                .font(Theme.text(12)).foregroundStyle(Theme.text3)
                        }
                        .padding(.top, 8)
                    } label: {
                        Text("Pings go to \(devicesSummary)").font(Theme.text(14, .bold)).foregroundStyle(Theme.text)
                    }
                    .tint(Theme.text2)
                }
            }
        }
        .task { await coop.loadDevices() }
    }

    private var devicesSummary: String {
        let names = coop.devices.map { $0.id == SessionStore.deviceID ? "this phone" : $0.label }
        switch names.count {
        case 1: return names[0]
        case 2: return "\(names[0]) and \(names[1])"
        default: return "\(names.count) devices"
        }
    }
}

private struct Label2Small: View {
    let text: String
    var body: some View { Text(text).font(Theme.text(13, .bold)).foregroundStyle(Theme.text2) }
}

/// The site's switch: a paper knob in an ink track that turns gold when on.
struct InkSwitch: ToggleStyle {
    func makeBody(configuration: Configuration) -> some View {
        HStack(alignment: .top, spacing: 12) {
            Button { configuration.isOn.toggle() } label: {
                Capsule()
                    .fill(configuration.isOn ? Theme.gold : Theme.pageDeep)
                    .frame(width: 50, height: 30)
                    .overlay(Capsule().strokeBorder(Theme.ink, lineWidth: Theme.outline))
                    .overlay(alignment: configuration.isOn ? .trailing : .leading) {
                        Circle().fill(Theme.paper).frame(width: 22, height: 22)
                            .overlay(Circle().strokeBorder(Theme.ink, lineWidth: 1.5)).padding(4)
                    }
                    .animation(.spring(response: 0.25, dampingFraction: 0.75), value: configuration.isOn)
            }
            .buttonStyle(.plain)
            .sensoryFeedback(.selection, trigger: configuration.isOn)
            configuration.label
        }
        .accessibilityElement(children: .combine)
        .accessibilityAddTraits(.isToggle)
        .accessibilityValue(configuration.isOn ? "On" : "Off")
    }
}

// MARK: - Right now

/// The room with its seats and the "Right now" sign (coop-play-view.js sceneHtml, skyHtml).
struct RightNowScene: View {
    let view: PlayView
    @Bindable var coop: CoopStore
    @Environment(AppModel.self) private var app

    private static let rooms = ["glory-a", "glory-b", "glory-c", "hive-a", "hive-b", "hive-c", "overgrowth-a", "overgrowth-b", "underdocks-a", "underdocks-b", "underdocks-c"]

    var body: some View {
        let seed = abs((app.player?.steamID ?? "x").hashValue)
        let room = Self.rooms[seed % Self.rooms.count]
        let members = view.match?.members ?? []
        let open = view.match.map { $0.locked == true ? 0 : max(0, 4 - $0.members.count) } ?? 3
        VStack(spacing: 0) {
            sign
            ZStack(alignment: .bottom) {
                // A background, so the picture never sets the card's width.
                Color.clear
                    .frame(maxWidth: .infinity)
                    .background { ArtImage([AppConfig.assetOrigin.appendingPathComponent("assets/stage/backdrops/\(room)-base-v2.webp")], contentMode: .fill) }
                    .overlay(Theme.ink.opacity(0.25))
                    .clipped()
                HStack(alignment: .bottom, spacing: 10) {
                    if members.isEmpty {
                        seat(name: app.player?.persona ?? "You", character: view.ticket?.character ?? coop.character, you: true)
                    } else {
                        ForEach(members) { seat(name: $0.name, character: $0.character, you: $0.isYou) }
                    }
                    ForEach(0..<open, id: \.self) { _ in
                        UnevenRoundedRectangle(topLeadingRadius: 30, topTrailingRadius: 30, style: .continuous)
                            .stroke(Theme.text2.opacity(0.7), style: StrokeStyle(lineWidth: 2, dash: [5, 4]))
                            .fill(Theme.ink.opacity(0.35))
                            .frame(width: 62, height: 104)
                            .overlay(Text("+").font(Theme.heading(20)).foregroundStyle(Theme.text2))
                            .padding(.bottom, 26)
                    }
                }
                .padding(.bottom, 12)
            }
            .frame(height: 210)
        }
        .clipShape(RoundedRectangle(cornerRadius: Theme.radius, style: .continuous))
        .overlay(RoundedRectangle(cornerRadius: Theme.radius, style: .continuous).strokeBorder(Theme.ink, lineWidth: Theme.outline))
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("Right now: \(view.looking(on: coop.branch)) looking, \(view.playingCount ?? 0) in a party, \(coop.aroundInGame) in Slay the Spire 2.")
    }

    private var sign: some View {
        HStack(spacing: 0) {
            count(view.looking(on: view.ticket?.branch ?? coop.branch), "looking")
            Rectangle().fill(Theme.line).frame(width: 1.5, height: 40)
            count(view.playingCount ?? 0, "in a party")
            Rectangle().fill(Theme.line).frame(width: 1.5, height: 40)
            count(coop.aroundInGame, "in STS2")
        }
        .padding(.vertical, 12)
        .frame(maxWidth: .infinity)
        .background(Theme.surface2)
        .overlay(alignment: .bottom) { Rectangle().fill(Theme.ink).frame(height: Theme.outline) }
        .overlay(alignment: .topLeading) {
            Text("RIGHT NOW").font(Theme.text(12, .heavy)).tracking(1.6).foregroundStyle(Theme.onPaper)
                .padding(.horizontal, 10).frame(height: 24)
                .background(Capsule().fill(Theme.gold)).overlay(Capsule().strokeBorder(Theme.ink, lineWidth: 1.5))
                .rotationEffect(.degrees(-3)).offset(x: 10, y: -10)
        }
        .padding(.top, 12)
    }

    private func count(_ value: Int, _ label: String) -> some View {
        VStack(spacing: 2) {
            Text("\(value)").font(Theme.display(26)).foregroundStyle(value > 0 ? Theme.gold : Theme.text)
            HStack(spacing: 5) {
                Circle().fill(value > 0 ? Theme.win : Theme.text3).frame(width: 7, height: 7)
                Text(label).font(Theme.text(13, .semibold)).foregroundStyle(Theme.text2)
            }
        }
        .frame(maxWidth: .infinity)
    }

    private func seat(name: String, character: String?, you: Bool) -> some View {
        VStack(spacing: 6) {
            Group {
                if let character {
                    ArtImage([Names.figure(character)]).shadow(color: Theme.ink, radius: 0, x: 2, y: 2)
                } else {
                    UnevenRoundedRectangle(topLeadingRadius: 34, topTrailingRadius: 34, style: .continuous)
                        .stroke(Theme.gold, lineWidth: 2.5)
                        .fill(Theme.ink.opacity(0.35))
                        .overlay(Text("?").font(Theme.heading(22)).foregroundStyle(Theme.gold))
                }
            }
            .frame(width: 70, height: 110)
            Text(name).font(Theme.text(12, .heavy)).foregroundStyle(you ? Theme.onPaper : Theme.text)
                .lineLimit(1).padding(.horizontal, 8).frame(height: 22)
                .background(Capsule().fill(you ? Theme.paper : Theme.surface2))
                .overlay(Capsule().strokeBorder(you ? Theme.gold : Theme.line, lineWidth: 1.5))
        }
    }
}

// MARK: - Share

/// "Share to Discord": the share sheet with the site's three-line post.
struct DiscordShare: View {
    let text: String

    var body: some View {
        ShareLink(item: text) {
            HStack(spacing: 10) {
                Image(systemName: "bubble.left.and.bubble.right.fill").font(.system(size: 15, weight: .bold))
                Text("Share to Discord").font(Theme.text(16, .heavy))
            }
            .foregroundStyle(.white)
            .frame(maxWidth: .infinity, minHeight: 48)
            .inkPanel(Color(hex: 0x5865F2), radius: Theme.radius)
        }
    }
}

/// "Bring someone": the post a friend would see, and ways to send it.
struct InvitePanel: View {
    @Bindable var coop: CoopStore
    @Environment(AppModel.self) private var app

    var body: some View {
        let view = coop.view
        let post = CoopText.post(view: view, me: app.player?.persona ?? "A player", character: view?.ticket?.character ?? coop.character, branch: view?.ticket?.branch ?? coop.branch)
        let seats = view?.match?.seatsLeft ?? 0
        VStack(alignment: .leading, spacing: 14) {
            Eyebrow(text: "Invite")
            Text("Bring someone").font(Theme.heading(24)).foregroundStyle(Theme.text)
            Text(view?.state == .searching ? "Post this where your friends are. Whoever taps Play first joins you."
                 : view?.state == .matched ? "\(seats == 1 ? "1 seat is" : "\(seats) seats are") open. Post this and a friend can take one before the run starts."
                 : "Other players aren't always around. Post this where your friends are, then tap Play.")
                .font(Theme.text(15)).foregroundStyle(Theme.text2).fixedSize(horizontal: false, vertical: true)
            VStack(alignment: .leading, spacing: 8) {
                Label("What gets posted", systemImage: "bubble.left.and.bubble.right.fill")
                    .font(Theme.text(12, .heavy)).foregroundStyle(Theme.onPaper2)
                Text((try? AttributedString(markdown: post, options: .init(interpretedSyntax: .inlineOnlyPreservingWhitespace))) ?? AttributedString(post))
                    .font(Theme.text(14)).foregroundStyle(Theme.onPaper)
            }
            .padding(14)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(Theme.paper)
            .overlay(alignment: .leading) { Rectangle().fill(Color(hex: 0x5865F2)).frame(width: 5) }
            .clipShape(RoundedRectangle(cornerRadius: Theme.radius, style: .continuous))
            .overlay(RoundedRectangle(cornerRadius: Theme.radius, style: .continuous).strokeBorder(Theme.ink, lineWidth: Theme.outline))
            DiscordShare(text: post)
            Button {
                UIPasteboard.general.string = "https://app.spirevault.app/coop?branch=\(view?.ticket?.branch ?? coop.branch)"
                coop.toast = "Link copied."
            } label: {
                Label("Copy link", systemImage: "link").font(Theme.text(15, .heavy)).foregroundStyle(Theme.text)
                    .frame(maxWidth: .infinity, minHeight: 44)
            }
            .buttonStyle(InkSquareStyle(fill: Theme.surface2))
        }
        .padding(20)
        .inkPanel()
    }
}
