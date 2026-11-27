import Observation
import SwiftUI

/// One look's colors (Web/styles/src/tokens/tokens.css and themes.css).
struct Palette: Sendable, Equatable {
    let id: String
    let name: String
    let note: String
    var ink = Color(hex: 0x0A0616)
    var page = Color(hex: 0x15102B)
    var pageDeep = Color(hex: 0x0F0A22)
    var surface1 = Color(hex: 0x231B4A)
    var surface2 = Color(hex: 0x2E2460)
    var line = Color(hex: 0x3B3080)
    var text = Color(hex: 0xFFF1CF)
    var text2 = Color(hex: 0xB7ABE0)
    var text3 = Color(hex: 0x8D81BD)
    var title = Color(hex: 0xFFD24A)
    var accent = Color(hex: 0xFF7A2F)
    var gold = Color(hex: 0xFFD24A)
    var win = Color(hex: 0x57E389)
    var loss = Color(hex: 0xFF6470)
    var info = Color(hex: 0x3FD9C4)
    var violet = Color(hex: 0xB583FF)
    var paper = Color(hex: 0xFFF1CF)
    var paper2 = Color(hex: 0xF1DCAE)
    var onPaper = Color(hex: 0x0A0616)
    var onPaper2 = Color(hex: 0x4D3D6E)
    /// Inked looks draw a 2pt ink outline and a hard offset shadow; Ember
    /// Vault a thin gold edge and a soft shadow.
    var outlineWidth: CGFloat = 2
    var outlineColor = Color(hex: 0x0A0616)
    var hardShadow = true

    static let inked = Palette(id: "inked", name: "Inked Codex", note: "The default")

    static let vault: Palette = {
        var p = Palette(id: "vault", name: "Ember Vault", note: "The classic palette")
        p.ink = Color(hex: 0x06040A); p.page = Color(hex: 0x0C0A14); p.pageDeep = Color(hex: 0x07050D)
        p.surface1 = Color(hex: 0x14111E); p.surface2 = Color(hex: 0x1C1729); p.line = Color(hex: 0x2C2640)
        p.text = Color(hex: 0xF4EDDC); p.text2 = Color(hex: 0xB6ABC4); p.text3 = Color(hex: 0x857C96)
        p.title = Color(hex: 0xF0C869); p.accent = Color(hex: 0xFF6B1A); p.gold = Color(hex: 0xD4AF37)
        p.win = Color(hex: 0x6DD97C); p.loss = Color(hex: 0xFF5F6D); p.info = Color(hex: 0x5AD6C8); p.violet = Color(hex: 0xA48BFF)
        p.paper = Color(hex: 0x1F1A2D); p.paper2 = Color(hex: 0x171322); p.onPaper = Color(hex: 0xF4EDDC); p.onPaper2 = Color(hex: 0xB6ABC4)
        p.outlineWidth = 1; p.outlineColor = Color(hex: 0xD4AF37, opacity: 0.38); p.hardShadow = false
        return p
    }()

    /// A climber's look: the inked base with their room's colors.
    private static func climber(_ id: String, _ name: String, _ note: String, bg: UInt32, deep: UInt32, s1: UInt32, s2: UInt32,
                                line: UInt32, t2: UInt32, t3: UInt32, title: UInt32?, accent: UInt32) -> Palette {
        var p = Palette(id: id, name: name, note: note)
        p.page = Color(hex: bg); p.pageDeep = Color(hex: deep); p.surface1 = Color(hex: s1); p.surface2 = Color(hex: s2)
        p.line = Color(hex: line); p.text2 = Color(hex: t2); p.text3 = Color(hex: t3); p.accent = Color(hex: accent)
        if let title { p.title = Color(hex: title) }
        return p
    }

    static let climbers: [Palette] = [
        climber("ironclad", "Ironclad", "Crimson dusk", bg: 0x1D0F18, deep: 0x150A11, s1: 0x331626, s2: 0x452036, line: 0x6A2C46, t2: 0xE3AFBA, t3: 0xB07F8C, title: nil, accent: 0xFF5A44),
        climber("silent", "Silent", "Emerald mist", bg: 0x0C1D1A, deep: 0x081512, s1: 0x14332D, s2: 0x1C453D, line: 0x2A6A5C, t2: 0xA9DCC7, t3: 0x78AB97, title: 0xE9FF8F, accent: 0x3FD97F),
        climber("defect", "Defect", "Azure storm", bg: 0x0B1630, deep: 0x070F22, s1: 0x142850, s2: 0x1C376C, line: 0x2C5290, t2: 0xADC9F0, t3: 0x7C9CC8, title: 0x8FE4FF, accent: 0x4FC6FF),
        climber("regent", "Regent", "Gilded hall", bg: 0x1B1409, deep: 0x120D05, s1: 0x32250E, s2: 0x453415, line: 0x6A5020, t2: 0xDFCA9D, t3: 0xAB976B, title: nil, accent: 0xFFC53A),
        climber("necrobinder", "Necrobinder", "Violet grave", bg: 0x150E2B, deep: 0x0E0920, s1: 0x26194E, s2: 0x33236A, line: 0x4A3690, t2: 0xC6B4F0, t3: 0x9785C6, title: 0xE2C8FF, accent: 0xB583FF),
    ]

    /// The choices, in the site's order ("auto" follows your most-played climber).
    static let choices: [(id: String, name: String, note: String)] = [
        ("inked", "Inked Codex", "The default"), ("vault", "Ember Vault", "The classic palette"), ("auto", "Auto", "Your main"),
    ] + climbers.map { ($0.id, $0.name, $0.note) }

    static func resolve(_ id: String, main: String?) -> Palette {
        switch id {
        case "vault": return vault
        case "auto":
            guard let main, var p = climbers.first(where: { $0.id == main }) else { return inked }
            p = Palette(id: "auto", name: "Auto", note: "Your main") .merged(with: p)
            return p
        default: return climbers.first { $0.id == id } ?? inked
        }
    }

    /// This palette's id and words with another's colors.
    private func merged(with colors: Palette) -> Palette {
        var p = colors
        p = Palette(id: id, name: name, note: note, ink: p.ink, page: p.page, pageDeep: p.pageDeep, surface1: p.surface1, surface2: p.surface2,
                    line: p.line, text: p.text, text2: p.text2, text3: p.text3, title: p.title, accent: p.accent, gold: p.gold, win: p.win,
                    loss: p.loss, info: p.info, violet: p.violet, paper: p.paper, paper2: p.paper2, onPaper: p.onPaper, onPaper2: p.onPaper2,
                    outlineWidth: p.outlineWidth, outlineColor: p.outlineColor, hardShadow: p.hardShadow)
        return p
    }
}

/// The chosen look, saved on this phone. Views read colors through `Theme`,
/// so a change redraws everything that uses them.
@Observable
final class ThemeStore: @unchecked Sendable {
    static let shared = ThemeStore()
    private static let key = "theme.choice"

    private(set) var choice: String
    private(set) var palette: Palette
    private var main: String?

    private init() {
        let saved = UserDefaults.standard.string(forKey: Self.key) ?? "inked"
        choice = saved
        palette = Palette.resolve(saved, main: nil)
    }

    @MainActor
    func choose(_ id: String) {
        choice = id
        UserDefaults.standard.set(id, forKey: Self.key)
        apply()
    }

    /// The most-played climber, for "Auto".
    @MainActor
    func setMain(_ key: String?) {
        guard key != main else { return }
        main = key
        if choice == "auto" { apply() }
    }

    @MainActor
    private func apply() {
        palette = Palette.resolve(choice, main: main)
        RootView.styleBars()
        RootView.restyleLiveBars()
    }
}

/// A tiny preview of a look: its page, a panel and its title color.
struct ThemeChip: View {
    let palette: Palette

    var body: some View {
        ZStack {
            RoundedRectangle(cornerRadius: 6).fill(palette.page)
            HStack(spacing: 3) {
                Capsule().fill(palette.title).frame(width: 14, height: 5)
                Circle().fill(palette.accent).frame(width: 6, height: 6)
            }
        }
        .frame(width: 40, height: 22)
        .overlay(RoundedRectangle(cornerRadius: 6).strokeBorder(palette.line, lineWidth: 1.5))
        .accessibilityHidden(true)
    }
}

/// The site's theme swatches: each a little room in its own colors.
struct ThemePicker: View {
    @Environment(AppModel.self) private var app

    var body: some View {
        let store = ThemeStore.shared
        LazyVGrid(columns: [GridItem(.flexible(), spacing: 12), GridItem(.flexible(), spacing: 12)], spacing: 14) {
            ForEach(Palette.choices, id: \.id) { choice in
                let palette = Palette.resolve(choice.id, main: Report(runs: app.runs.runs).byCharacter.first?.key)
                let on = store.choice == choice.id
                Button { store.choose(choice.id) } label: {
                    VStack(alignment: .leading, spacing: 8) {
                        ZStack(alignment: .topLeading) {
                            LinearGradient(colors: [palette.surface2, palette.page], startPoint: .top, endPoint: .bottom)
                            Capsule().fill(palette.title).frame(width: 34, height: 7).padding(10)
                            Circle().fill(palette.accent).frame(width: 9, height: 9).frame(maxWidth: .infinity, alignment: .trailing).padding(10)
                            RoundedRectangle(cornerRadius: 5).fill(palette.surface1).frame(width: 56, height: 18)
                                .overlay(RoundedRectangle(cornerRadius: 5).strokeBorder(palette.line, lineWidth: 1))
                                .frame(maxHeight: .infinity, alignment: .bottomLeading).padding(10)
                            RoundedRectangle(cornerRadius: 3).fill(palette.paper).frame(width: 14, height: 20)
                                .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .bottomTrailing).padding(12)
                        }
                        .frame(height: 74)
                        .clipShape(RoundedRectangle(cornerRadius: 10, style: .continuous))
                        VStack(alignment: .leading, spacing: 1) {
                            Text(choice.name).font(Theme.text(14, .heavy)).foregroundStyle(Theme.text)
                            Text(choice.note).font(Theme.text(12)).foregroundStyle(Theme.text2)
                        }
                        .padding(.horizontal, 4)
                    }
                    .padding(8)
                    .background(RoundedRectangle(cornerRadius: Theme.radius, style: .continuous).fill(on ? Theme.surface2 : .clear))
                    .overlay(RoundedRectangle(cornerRadius: Theme.radius, style: .continuous).strokeBorder(on ? Theme.gold : Theme.line, lineWidth: on ? 2.5 : 1.5))
                }
                .buttonStyle(.plain)
                .accessibilityLabel("\(choice.name), \(choice.note)")
                .accessibilityAddTraits(on ? .isSelected : [])
            }
        }
        .sensoryFeedback(.selection, trigger: store.choice)
    }
}
