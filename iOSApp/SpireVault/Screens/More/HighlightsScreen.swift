import SwiftUI

/// A run someone shared (Backend/src/highlights.ts HighlightView).
struct Highlight: Decodable, Sendable, Identifiable, Equatable {
    struct ShareRun: Decodable, Sendable, Equatable {
        let character: String
        let ascension: Int
        let floorReached: Int
        let won: Bool
        let playTimeSeconds: Int
        let startedAt: String?
        let gameMode: String?
        let wasAbandoned: Bool?
        let seed: String?
        let modifiers: [String]?
        let killedBy: String?
        let relics: [String]
        let deckHighlights: [String]
    }

    let id: String
    let authorID: String
    let authorPersona: String
    let authorAvatar: String?
    let caption: String?
    let run: ShareRun
    let reactions: [String: Int]
    let commentCount: Int
    let createdAt: String
    let viewerReactions: [String]?

    var created: Date { WireDate.parse(createdAt) ?? .distantPast }
    var totalReactions: Int { reactions.values.reduce(0, +) }
    var featured: Bool { totalReactions >= 5 }
}

struct HighlightComment: Decodable, Sendable, Identifiable, Equatable {
    let id: String
    let authorID: String
    let authorPersona: String
    let authorAvatar: String?
    let text: String
    let createdAt: String
}

enum HighlightsAPI {
    static let emojis = ["🔥", "❤️", "👏", "🎯", "💀", "😂"]
    private struct List: Decodable { let items: [Highlight] }
    private struct One: Decodable { let highlight: Highlight }
    private struct Comments: Decodable { let comments: [HighlightComment] }

    static func feed() async throws(API.Failure) -> [Highlight] { try await API.call("GET", "highlights", as: List.self).items }
    static func react(_ id: String, _ emoji: String) async throws(API.Failure) -> Highlight {
        try await API.call("POST", "highlights/\(id)/reactions", body: ["emoji": emoji], as: One.self).highlight
    }
    static func comments(_ id: String) async throws(API.Failure) -> [HighlightComment] { try await API.call("GET", "highlights/\(id)/comments", as: Comments.self).comments }
    static func comment(_ id: String, _ text: String) async throws(API.Failure) -> Highlight {
        try await API.call("POST", "highlights/\(id)/comments", body: ["text": text], as: One.self).highlight
    }
    static func delete(_ id: String, comment: String) async throws(API.Failure) {
        _ = try await API.raw("DELETE", "highlights/\(id)/comments/\(comment)")
    }

    /// "just now", "5 min ago", "3h ago", "2d ago".
    static func ago(_ date: Date) -> String {
        let s = Date().timeIntervalSince(date)
        if s < 120 { return "just now" }
        if s < 3600 { return "\(Int((s / 60).rounded())) min ago" }
        if s < 86_400 { return s < 5400 ? "1h ago" : "\(Int((s / 3600).rounded()))h ago" }
        return "\(Int((s / 86_400).rounded()))d ago"
    }
}

/// Community highlights: runs other players chose to share. React, comment,
/// filter and sort (script.js renderHighlights).
struct HighlightsScreen: View {
    @Environment(AppModel.self) private var app
    @Environment(\.scenePhase) private var phase
    @State private var items: [Highlight]?
    @State private var failed = false
    @AppStorage("highlights.filter") private var filter = "all"
    @AppStorage("highlights.sort") private var sort = "recent"
    @AppStorage("highlights.lastSeenAt") private var lastSeen: Double = 0
    @State private var toast: String?

    var body: some View {
        TabPage(title: "Community highlights", subtitle: "Runs the community is excited to share. React, leave a quick comment, or post your own from the share sheet on any run.", header: .title, pushed: true) {
            if app.isGuest {
                LockedPanel(eyebrow: "Highlights · signed-in players", title: "Sign in to see community highlights",
                            text: "Runs other players chose to share. React, leave a comment, or post one of your own.")
            } else {
                VStack(alignment: .leading, spacing: 20) {
                    controls
                    feed
                }
            }
        }
        .task { if !app.isGuest { await load() } }
        .task(id: phase) {
            while phase == .active && !Task.isCancelled {
                try? await Task.sleep(for: .seconds(30))
                await load()
            }
        }
        .overlay(alignment: .bottom) { ToastView(text: $toast) }
    }

    private var controls: some View {
        VStack(alignment: .leading, spacing: 12) {
            ChipRow(title: "Show", choices: [("all", "All"), ("mine", "Mine"), ("week", "This week"), ("featured", "Featured ★")], selected: filter) { filter = $0 }
            HStack(spacing: 12) {
                Eyebrow(text: "Sort")
                Menu {
                    Picker("Sort", selection: $sort) {
                        Text("Newest").tag("recent"); Text("Most reactions").tag("reactions")
                        Text("Most comments").tag("comments"); Text("Highest floor").tag("floor")
                    }
                } label: {
                    HStack {
                        Text(["recent": "Newest", "reactions": "Most reactions", "comments": "Most comments", "floor": "Highest floor"][sort] ?? "Newest")
                            .font(Theme.text(16, .semibold)).foregroundStyle(Theme.text)
                        Spacer()
                        Image(systemName: "chevron.down").font(.system(size: 12, weight: .heavy)).foregroundStyle(Theme.text2)
                    }
                    .padding(.horizontal, 16).frame(height: 46).background(Capsule().fill(Theme.pageDeep))
                }
                Button { Task { items = nil; await load() } } label: {
                    Image(systemName: "arrow.clockwise").font(.system(size: 15, weight: .bold)).foregroundStyle(Theme.text).frame(width: 46, height: 46)
                }
                .buttonStyle(InkSquareStyle())
                .accessibilityLabel("Refresh feed")
            }
        }
        .sensoryFeedback(.selection, trigger: filter)
    }

    @ViewBuilder private var feed: some View {
        if let items {
            let shown = arranged(items)
            if items.isEmpty {
                EmptyPanel(symbol: "star.fill", title: "No highlights yet.", text: "Finish a run you're proud of, open it from Recent Runs, tap Share, and post it to the community.")
            } else if shown.isEmpty {
                EmptyPanel(symbol: "star.fill", title: "Nothing here.", text: [
                    "mine": "You haven't shared a highlight yet. Open a run from Recent Runs and hit Share.",
                    "week": "Nothing new in the last 7 days. Try All to see the full feed.",
                    "featured": "No featured highlights yet — those are runs with 5+ reactions.",
                ][filter] ?? "No highlights match this view.")
            } else {
                LazyVStack(spacing: 24) {
                    ForEach(shown) { item in
                        HighlightCard(item: item, me: app.player?.steamID) { updated in
                            if let i = self.items?.firstIndex(where: { $0.id == updated.id }) { self.items?[i] = updated }
                        } toast: { toast = $0 }
                    }
                }
            }
        } else if failed {
            EmptyPanel(symbol: "wifi.exclamationmark", title: "Can't reach SpireVault", text: "Pull down or tap refresh to try again.")
        } else {
            HStack(spacing: 12) {
                ProgressView().tint(Theme.gold)
                Text("Loading community highlights…").font(Theme.text(15)).foregroundStyle(Theme.text2)
            }
            .frame(maxWidth: .infinity, minHeight: 120)
            .inkPanel()
        }
    }

    private func arranged(_ items: [Highlight]) -> [Highlight] {
        let weekAgo = Date().addingTimeInterval(-7 * 86_400)
        let filtered = items.filter { item in
            switch filter {
            case "mine": return item.authorID == app.player?.steamID
            case "week": return item.created >= weekAgo
            case "featured": return item.featured
            default: return true
            }
        }
        return filtered.sorted { a, b in
            switch sort {
            case "reactions" where a.totalReactions != b.totalReactions: return a.totalReactions > b.totalReactions
            case "comments" where a.commentCount != b.commentCount: return a.commentCount > b.commentCount
            case "floor" where a.run.floorReached != b.run.floorReached: return a.run.floorReached > b.run.floorReached
            default: return a.created > b.created
            }
        }
    }

    private func load() async {
        guard !app.isGuest else { return }
        do {
            let fresh = try await HighlightsAPI.feed()
            items = fresh
            failed = false
            lastSeen = max(lastSeen, fresh.map { $0.created.timeIntervalSince1970 }.max() ?? 0)
        } catch {
            if items == nil { failed = true }
        }
    }
}

/// One shared run: the hero plate, who shared it, the stats, relics and
/// cards, reactions and comments (script.js renderHighlightCard).
private struct HighlightCard: View {
    let item: Highlight
    let me: String?
    let replace: (Highlight) -> Void
    let toast: (String) -> Void

    @State private var commentsOpen = false
    @State private var comments: [HighlightComment]?
    @State private var draft = ""
    @State private var posting = false
    @State private var copied = false
    @State private var pendingDelete: HighlightComment?

    var body: some View {
        let run = item.run
        let color = Names.color(run.character)
        VStack(alignment: .leading, spacing: 0) {
            hero(run, color: color)
            VStack(alignment: .leading, spacing: 14) {
                HStack(spacing: 10) {
                    ArtImage([item.authorAvatar.flatMap(URL.init(string:))], contentMode: .fill)
                        .background { ZStack { Theme.surface2; Image("Crest").resizable().scaledToFit().padding(3) } }
                        .frame(width: 36, height: 36).clipShape(Circle())
                        .overlay(Circle().strokeBorder(Theme.ink, lineWidth: Theme.outline))
                    VStack(alignment: .leading, spacing: 1) {
                        Text(item.authorPersona.isEmpty ? "Steam User" : item.authorPersona).font(Theme.text(15, .heavy)).foregroundStyle(Theme.text)
                        Text(HighlightsAPI.ago(item.created)).font(Theme.text(12)).foregroundStyle(Theme.text3)
                    }
                }
                if let caption = item.caption, !caption.isEmpty {
                    Text(caption).font(Theme.text(15).italic()).foregroundStyle(Theme.text)
                        .padding(.leading, 12).overlay(alignment: .leading) { Rectangle().fill(color).frame(width: 3) }
                }
                stats(run)
                if !run.relics.isEmpty { strip("Relics", run.relics.count) { ForEach(run.relics, id: \.self) { relic in
                    ArtImage(Names.relicArt(relic)).frame(width: 34, height: 34).frame(width: 46, height: 46)
                        .background(Circle().fill(Theme.ink)).accessibilityLabel(Names.relic(relic))
                } } }
                if !run.deckHighlights.isEmpty { strip("Deck highlights", run.deckHighlights.count) { ForEach(run.deckHighlights, id: \.self) { card in
                    CardFace(card: card, width: 52)
                        .accessibilityLabel(Names.card(card) + (card.contains("+") ? "+" : ""))
                } } }
                footer
                if commentsOpen { commentsSection }
            }
            .padding(16)
        }
        .background(Theme.surface1)
        .clipShape(RoundedRectangle(cornerRadius: Theme.radiusLarge, style: .continuous))
        .inkPanel(radius: Theme.radiusLarge)
        .confirmationDialog("Delete this comment?", isPresented: Binding(get: { pendingDelete != nil }, set: { if !$0 { pendingDelete = nil } }), titleVisibility: .visible) {
            Button("Delete", role: .destructive) { if let comment = pendingDelete { Task { await deleteComment(comment) } } }
        }
    }

    private func hero(_ run: Highlight.ShareRun, color: Color) -> some View {
        let result = run.won ? ("Victory", Theme.win) : run.wasAbandoned == true ? ("Abandoned", Theme.text3) : ("Defeat", Theme.loss)
        let mode = run.gameMode ?? ""
        let modeBadge: String? = mode == "daily" ? "★ Daily Run" : mode.contains("blitz") ? "⚡︎ Blitz" : mode.contains("dread") ? "☠︎ Dread"
            : (mode == "custom" || mode == "trial") ? "⚙︎ \(Names.prettify(mode))" : nil
        let ascension = mode == "daily" || mode.contains("dread") ? nil : (mode.contains("blitz") ? "Blitz Ascension \(run.ascension)" : "Ascension \(run.ascension)")
        let fate = run.won ? "Cleared on Floor \(run.floorReached)" : run.wasAbandoned == true ? "Abandoned on Floor \(run.floorReached)" : "Fell on Floor \(run.floorReached)"
        return Color.clear
            .frame(height: 184)
            .frame(maxWidth: .infinity)
            .background {
                ZStack(alignment: .bottomTrailing) {
                    LinearGradient(colors: [color.opacity(0.75), color.opacity(0.4)], startPoint: .bottomTrailing, endPoint: .topLeading)
                    ArtImage([Names.portrait(run.character)])
                        .frame(height: 200).padding(.trailing, 8).offset(y: 10)
                        .shadow(color: Theme.ink, radius: 0, x: 3, y: 3)
                    LinearGradient(colors: [Theme.ink.opacity(0.75), .clear], startPoint: .leading, endPoint: .trailing)
                }
            }
            .overlay(alignment: .bottomLeading) {
                VStack(alignment: .leading, spacing: 6) {
                    HStack(spacing: 6) {
                        pill(result.0.uppercased(), result.1)
                        if let modeBadge { pill(modeBadge.uppercased(), mode == "daily" ? Theme.gold : Theme.info) }
                        if item.featured { pill("★ FEATURED", Theme.title) }
                    }
                    HStack(alignment: .firstTextBaseline, spacing: 8) {
                        Text(Names.character(run.character)).font(Theme.display(30)).inkTitle(Theme.text, shadow: 2)
                        if let ascension { Text(ascension).font(Theme.text(12, .heavy)).foregroundStyle(Theme.ink).padding(.horizontal, 8).frame(height: 22).background(Capsule().fill(Theme.paper)) }
                    }
                    Text([fate, RunsLogic.playTime(run.playTimeSeconds) == "—" ? "0m" : RunsLogic.playTime(run.playTimeSeconds)].joined(separator: " • "))
                        .font(Theme.text(13, .semibold)).foregroundStyle(Theme.text)
                }
                .padding(16)
            }
            .overlay(alignment: .bottom) { Rectangle().fill(Theme.ink).frame(height: Theme.outline) }
            .clipped()
    }

    private func pill(_ text: String, _ color: Color) -> some View {
        Text(text).font(Theme.text(11, .heavy)).tracking(0.6).foregroundStyle(Theme.ink)
            .padding(.horizontal, 8).frame(height: 22).background(Capsule().fill(color))
            .overlay(Capsule().strokeBorder(Theme.ink, lineWidth: 1.5))
    }

    private func stats(_ run: Highlight.ShareRun) -> some View {
        let mode = run.gameMode ?? ""
        var cells: [(String, String)] = []
        if mode == "daily" || mode.contains("dread") { cells.append(("Mode", mode == "daily" ? "Daily" : "Dread")) }
        else { cells.append((mode.contains("blitz") ? "Blitz ascension" : "Ascension", "A\(run.ascension)")) }
        cells.append((run.won ? "Cleared at floor" : run.wasAbandoned == true ? "Quit on floor" : "Final floor", "\(run.floorReached)"))
        cells.append(("Run time", RunsLogic.playTime(run.playTimeSeconds)))
        if !run.won, run.wasAbandoned != true, let killer = run.killedBy, !killer.isEmpty { cells.append(("Killed by", Names.boss(killer))) }
        if let seed = run.seed, !seed.isEmpty { cells.append(("Seed", String(seed.prefix(12)))) }
        return LazyVGrid(columns: [GridItem(.flexible()), GridItem(.flexible()), GridItem(.flexible())], alignment: .leading, spacing: 10) {
            ForEach(cells, id: \.0) { label, value in
                VStack(alignment: .leading, spacing: 2) {
                    Text(label.uppercased()).font(Theme.text(10, .heavy)).tracking(1).foregroundStyle(Theme.text2)
                    Text(value).font(Theme.text(15, .heavy)).foregroundStyle(Theme.text).lineLimit(1).minimumScaleFactor(0.7)
                }
                .accessibilityElement(children: .combine)
            }
        }
    }

    private func strip<Content: View>(_ title: String, _ count: Int, @ViewBuilder content: () -> Content) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack(spacing: 8) {
                Text(title).font(Theme.text(13, .heavy)).foregroundStyle(Theme.text2)
                Text("\(count)").font(Theme.text(11, .heavy)).foregroundStyle(Theme.ink).padding(.horizontal, 7).frame(height: 18).background(Capsule().fill(Theme.text2))
            }
            ScrollView(.horizontal) { HStack(spacing: 8) { content() }.padding(.vertical, 2) }.scrollIndicators(.hidden)
        }
    }

    private var footer: some View {
        let mine = Set(item.viewerReactions ?? [])
        return FlowLayout(spacing: 8) {
            ForEach(HighlightsAPI.emojis.filter { (item.reactions[$0] ?? 0) > 0 }, id: \.self) { emoji in
                Button { react(emoji) } label: {
                    Text("\(emoji) \(item.reactions[emoji] ?? 0)").font(Theme.text(14, .heavy)).foregroundStyle(Theme.text)
                        .padding(.horizontal, 10).frame(height: 34)
                        .background(Capsule().fill(mine.contains(emoji) ? Theme.surface2 : Theme.pageDeep))
                        .overlay(Capsule().strokeBorder(mine.contains(emoji) ? Theme.gold : Theme.line, lineWidth: 1.5))
                }
                .buttonStyle(.plain)
            }
            Menu {
                ForEach(HighlightsAPI.emojis, id: \.self) { emoji in
                    Button { react(emoji) } label: { Text(mine.contains(emoji) ? "\(emoji)  ✓" : emoji) }
                }
            } label: {
                Label("React", systemImage: "face.smiling").font(Theme.text(14, .heavy)).foregroundStyle(Theme.text)
                    .padding(.horizontal, 12).frame(height: 34).background(Capsule().fill(Theme.pageDeep))
            }
            Button {
                withAnimation { commentsOpen.toggle() }
                if commentsOpen && comments == nil { Task { await loadComments() } }
            } label: {
                Text(item.commentCount > 0 ? "💬 \(Stats.plural(item.commentCount, "comment"))" : "💬 Comment")
                    .font(Theme.text(14, .heavy)).foregroundStyle(Theme.text)
                    .padding(.horizontal, 12).frame(height: 34).background(Capsule().fill(Theme.pageDeep))
            }
            .buttonStyle(.plain)
            Button {
                UIPasteboard.general.string = "https://app.spirevault.app/?tab=highlights#h-\(item.id)"
                copied = true
                toast("Highlight link copied.")
            } label: {
                Label(copied ? "Copied!" : "Link", systemImage: "link").font(Theme.text(14, .heavy)).foregroundStyle(Theme.text)
                    .padding(.horizontal, 12).frame(height: 34).background(Capsule().fill(Theme.pageDeep))
            }
            .buttonStyle(.plain)
            .task(id: copied) { if copied { try? await Task.sleep(for: .seconds(1.4)); copied = false } }
        }
        .sensoryFeedback(.selection, trigger: item.viewerReactions ?? [])
    }

    private var commentsSection: some View {
        VStack(alignment: .leading, spacing: 12) {
            DashedRule()
            if let comments {
                if comments.isEmpty { Text("No comments yet.").font(Theme.text(14)).foregroundStyle(Theme.text3) }
                ForEach(comments) { comment in
                    HStack(alignment: .top, spacing: 10) {
                        ArtImage([comment.authorAvatar.flatMap(URL.init(string:))], contentMode: .fill)
                            .background { ZStack { Theme.surface2; Image("Crest").resizable().scaledToFit().padding(3) } }
                            .frame(width: 28, height: 28).clipShape(Circle())
                        VStack(alignment: .leading, spacing: 2) {
                            HStack(spacing: 6) {
                                Text(comment.authorPersona).font(Theme.text(13, .heavy)).foregroundStyle(Theme.text)
                                Text(HighlightsAPI.ago(WireDate.parse(comment.createdAt) ?? .now)).font(Theme.text(11)).foregroundStyle(Theme.text3)
                            }
                            Text(comment.text).font(Theme.text(14)).foregroundStyle(Theme.text)
                        }
                        Spacer()
                        if comment.authorID == me {
                            Button { pendingDelete = comment } label: {
                                Image(systemName: "xmark").font(.system(size: 11, weight: .heavy)).foregroundStyle(Theme.text3).frame(width: 30, height: 30)
                            }
                            .accessibilityLabel("Delete your comment")
                        }
                    }
                }
            } else {
                Text("Loading comments…").font(Theme.text(14)).foregroundStyle(Theme.text3)
            }
            VStack(alignment: .trailing, spacing: 6) {
                TextField("", text: $draft, prompt: Text("Add a comment…").foregroundStyle(Theme.text3), axis: .vertical)
                    .font(Theme.text(15)).foregroundStyle(Theme.text).lineLimit(2...5)
                    .padding(12).background(RoundedRectangle(cornerRadius: Theme.radius, style: .continuous).fill(Theme.pageDeep))
                    .onChange(of: draft) { _, text in if text.count > 280 { draft = String(text.prefix(280)) } }
                HStack {
                    Text("\(draft.count) / 280").font(Theme.text(12)).foregroundStyle(Theme.text3)
                    Spacer()
                    Button { Task { await post() } } label: {
                        Text("Post").font(Theme.text(14, .heavy)).foregroundStyle(Theme.ink).padding(.horizontal, 16).frame(height: 36)
                    }
                    .buttonStyle(InkSquareStyle(fill: Theme.accent))
                    .disabled(posting || draft.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
                }
            }
        }
    }

    private func react(_ emoji: String) {
        Task {
            do {
                replace(try await HighlightsAPI.react(item.id, emoji))
            } catch let failure as API.Failure {
                if case .server(429, _) = failure { toast("Slow down a bit.") } else { toast("Reaction failed.") }
            } catch {
                toast("Reaction failed.")
            }
        }
    }

    private func loadComments() async {
        do { comments = try await HighlightsAPI.comments(item.id) } catch { comments = []; toast("Couldn't load comments.") }
    }

    private func post() async {
        let text = draft.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !text.isEmpty else { return }
        posting = true
        defer { posting = false }
        do {
            replace(try await HighlightsAPI.comment(item.id, text))
            draft = ""
            await loadComments()
        } catch {
            if case .server(429, _) = error { toast("Slow down — give it a moment.") } else { toast("Couldn't post that.") }
        }
    }

    private func deleteComment(_ comment: HighlightComment) async {
        do {
            try await HighlightsAPI.delete(item.id, comment: comment.id)
            await loadComments()
        } catch {
            toast("Couldn't delete that comment.")
        }
    }
}
