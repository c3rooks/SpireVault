import SwiftUI

/// One News post, as iOSApp/scripts/build-news.mjs writes it.
struct NewsPost: Decodable, Sendable, Identifiable, Hashable {
    struct Banner: Decodable, Sendable, Hashable { let src: String; let alt: String }
    struct Block: Decodable, Sendable, Hashable {
        let type: String
        let text: String?
        let title: String?
        let items: [String]?
        let ordered: Bool?
        let replaced: Bool?
    }
    struct Link: Decodable, Sendable, Hashable { let text: String; let href: String }

    let id: String
    let eyebrow: String
    let title: String
    let readTime: String
    let tags: [String]
    let banner: Banner?
    let blocks: [Block]
    let links: [Link]
}

/// The posts: the site's live news.json when it answers, the copy shipped
/// in the app otherwise.
enum NewsFeed {
    private struct File: Decodable { let latest: String; let posts: [NewsPost] }

    static let bundled: [NewsPost] = {
        guard let url = Bundle.main.url(forResource: "news", withExtension: "json"),
              let data = try? Data(contentsOf: url),
              let file = try? JSONDecoder().decode(File.self, from: data)
        else { return [] }
        return file.posts
    }()

    /// The newest post's id, for the NEW pill on More.
    static var latestStamp: String { bundled.first?.id ?? "" }

    static func live() async -> [NewsPost]? {
        var request = URLRequest(url: AppConfig.productionOrigin.appendingPathComponent("news.json"))
        request.cachePolicy = .reloadRevalidatingCacheData
        request.timeoutInterval = 10
        guard let (data, response) = try? await URLSession.shared.data(for: request),
              (response as? HTTPURLResponse)?.statusCode == 200,
              let file = try? JSONDecoder().decode(File.self, from: data), !file.posts.isEmpty
        else { return nil }
        return file.posts
    }
}

/// News & updates: slips for every post along the top, the chosen post on
/// paper below (community.css news rail on phones).
struct NewsScreen: View {
    var selectID: String? = nil
    @State private var posts = NewsFeed.bundled
    @State private var selected: String?
    @AppStorage("more.newsSeen") private var newsSeen = ""
    @Environment(\.openURL) private var openURL

    var body: some View {
        let current = posts.first { $0.id == selected } ?? posts.first
        ScrollViewReader { proxy in
            TabPage(title: "News & updates", subtitle: "Fixes, new features and what's next, from Corey.", header: .title, pushed: true) {
                VStack(alignment: .leading, spacing: 20) {
                    ScrollView(.horizontal) {
                        LazyHStack(spacing: 10) {
                            ForEach(posts) { post in slip(post, on: post.id == current?.id) }
                        }
                        .scrollTargetLayout()
                        .padding(.vertical, 6).padding(.trailing, 6)
                    }
                    .scrollTargetBehavior(.viewAligned)
                    .scrollIndicators(.hidden)
                    .contentMargins(.horizontal, 16, for: .scrollContent)
                    .padding(.horizontal, -16)
                    .id("top")
                    if let current { PostView(post: current) { id in select(id, proxy) } }
                }
            }
        }
        .task {
            selected = selectID ?? selected
            newsSeen = NewsFeed.latestStamp
            if let fresh = await NewsFeed.live() { posts = fresh }
        }
        .sensoryFeedback(.selection, trigger: selected)
    }

    private func select(_ id: String, _ proxy: ScrollViewProxy) {
        withAnimation(.easeInOut(duration: 0.25)) { selected = id }
        withAnimation { proxy.scrollTo("top", anchor: .top) }
    }

    private func slip(_ post: NewsPost, on: Bool) -> some View {
        Button { selected = post.id } label: {
            VStack(alignment: .leading, spacing: 8) {
                Text(post.eyebrow.uppercased()).font(Theme.text(11, .heavy)).tracking(0.8)
                    .foregroundStyle(on ? Theme.onPaper2 : Color(hex: 0xFF9A5C)).lineLimit(1)
                Text(post.title).font(Theme.text(13, .heavy)).foregroundStyle(on ? Theme.onPaper : Theme.text)
                    .multilineTextAlignment(.leading).lineLimit(3, reservesSpace: true)
                HStack(spacing: 6) {
                    ForEach(post.tags.prefix(2), id: \.self) { tag in
                        Text(tag).font(Theme.text(11, .bold)).foregroundStyle(on ? Theme.onPaper : Theme.text2)
                            .padding(.horizontal, 8).frame(height: 22)
                            .overlay(Capsule().strokeBorder(on ? Theme.onPaper : Theme.line, lineWidth: 1.5))
                    }
                }
            }
            .padding(14)
            .frame(width: 236, alignment: .leading)
            .inkPanel(on ? Theme.paper : Theme.surface1, radius: Theme.radius, shadow: 3)
        }
        .buttonStyle(PressableCard())
        .accessibilityAddTraits(on ? .isSelected : [])
    }
}

/// One post on paper: banner, eyebrow, title, byline, body, tags and links.
private struct PostView: View {
    let post: NewsPost
    let openPost: (String) -> Void

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            if let banner = post.banner {
                ArtImage([AppConfig.assetOrigin.appendingPathComponent(banner.src)])
                    .aspectRatio(contentMode: .fit)
                    .clipShape(RoundedRectangle(cornerRadius: 10, style: .continuous))
                    .overlay(RoundedRectangle(cornerRadius: 10, style: .continuous).strokeBorder(Theme.ink, lineWidth: Theme.outline))
                    .padding(10)
                    .accessibilityLabel(banner.alt)
            }
            VStack(alignment: .leading, spacing: 14) {
                Text(post.eyebrow.uppercased()).font(Theme.text(12, .heavy)).tracking(1).foregroundStyle(Theme.paper)
                    .padding(.horizontal, 12).frame(height: 28).background(Capsule().fill(Theme.accent))
                    .overlay(Capsule().strokeBorder(Theme.ink, lineWidth: 1.5))
                Text(post.title).font(Theme.display(30)).foregroundStyle(Theme.onPaper).fixedSize(horizontal: false, vertical: true)
                    .accessibilityAddTraits(.isHeader)
                (Text("Corey").bold() + Text("  ·  \(post.readTime)")).font(Theme.text(14)).foregroundStyle(Theme.onPaper2)
                DashedRule(color: Theme.onPaper2.opacity(0.35))
                ForEach(Array(post.blocks.enumerated()), id: \.offset) { _, block in blockView(block) }
                if !post.tags.isEmpty {
                    FlowLayout(spacing: 6) {
                        ForEach(post.tags, id: \.self) { tag in
                            Text(tag).font(Theme.text(12, .bold)).foregroundStyle(Theme.onPaper)
                                .padding(.horizontal, 10).frame(height: 26)
                                .background(Capsule().fill(Theme.paper2))
                                .overlay(Capsule().strokeBorder(Theme.onPaper, lineWidth: 1.2))
                        }
                    }
                    .padding(.top, 6)
                }
                ForEach(post.links, id: \.self) { link in
                    if let url = URL(string: link.href) {
                        Link(destination: url) {
                            Text("\(link.text) →").font(Theme.text(15, .heavy)).foregroundStyle(Theme.accent)
                        }
                    }
                }
            }
            .padding(.horizontal, 18).padding(.vertical, 18)
        }
        .background(LinearGradient(colors: [Theme.paper, Theme.paper2.opacity(0.6)], startPoint: .top, endPoint: .bottom))
        .clipShape(RoundedRectangle(cornerRadius: Theme.radiusLarge, style: .continuous))
        .inkPanel(Theme.paper, radius: Theme.radiusLarge)
        .environment(\.openURL, OpenURLAction { url in
            if url.fragment?.hasPrefix("news-") == true, let id = url.fragment?.dropFirst(5) {
                openPost(String(id))
                return .handled
            }
            return .systemAction
        })
    }

    @ViewBuilder private func blockView(_ block: NewsPost.Block) -> some View {
        switch block.type {
        case "lede":
            rich(block.text ?? "").font(Theme.text(18, .medium)).foregroundStyle(Theme.onPaper)
        case "h":
            HStack(spacing: 10) {
                Rectangle().fill(Theme.accent).frame(width: 10, height: 10).rotationEffect(.degrees(45))
                Text(block.text ?? "").font(Theme.heading(20)).foregroundStyle(Theme.onPaper)
            }
            .padding(.top, 8)
            .accessibilityAddTraits(.isHeader)
        case "signoff":
            rich(block.text ?? "").font(Theme.display(22)).foregroundStyle(Theme.onPaper)
        case "list":
            VStack(alignment: .leading, spacing: 8) {
                ForEach(Array((block.items ?? []).enumerated()), id: \.offset) { index, item in
                    HStack(alignment: .firstTextBaseline, spacing: 10) {
                        Text(block.ordered == true ? "\(index + 1)." : "•").font(Theme.text(16, .heavy)).foregroundStyle(Theme.accent)
                        rich(item).font(Theme.text(16)).foregroundStyle(Theme.onPaper)
                    }
                }
            }
        case "feature":
            VStack(alignment: .leading, spacing: 6) {
                HStack(spacing: 8) {
                    if block.replaced == true {
                        Text("Replaced").font(Theme.text(11, .heavy)).foregroundStyle(Theme.paper)
                            .padding(.horizontal, 8).frame(height: 20).background(Capsule().fill(Theme.onPaper2))
                    }
                    Text(block.title ?? "").font(Theme.text(16, .heavy)).foregroundStyle(Theme.onPaper)
                }
                rich(block.text ?? "").font(Theme.text(15)).foregroundStyle(Theme.onPaper)
            }
            .padding(14)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(RoundedRectangle(cornerRadius: Theme.radius, style: .continuous).fill(Theme.paper2.opacity(0.7)))
            .overlay(RoundedRectangle(cornerRadius: Theme.radius, style: .continuous).strokeBorder(Theme.onPaper.opacity(0.25), lineWidth: 1.5))
        default:
            rich(block.text ?? "").font(Theme.text(16)).foregroundStyle(Theme.onPaper).lineSpacing(3)
        }
    }

    private func rich(_ text: String) -> Text {
        let options = AttributedString.MarkdownParsingOptions(interpretedSyntax: .inlineOnlyPreservingWhitespace)
        var value = (try? AttributedString(markdown: text, options: options)) ?? AttributedString(text)
        for run in value.runs where run.link != nil { value[run.range].foregroundColor = Theme.accent; value[run.range].underlineStyle = .single }
        return Text(value)
    }
}
