import CoreText
import SwiftUI

/// The Inked Codex look, as native colors, type and ink.
///
/// Values mirror `Web/styles/src/tokens/tokens.css` so the app and the site
/// read as one product: deep indigo pages, paper cards, gold titles, and
/// everything outlined in ink with a hard offset shadow.
enum Theme {
    // MARK: Color (from the chosen look, ThemeStore)

    static var ink: Color { ThemeStore.shared.palette.ink }
    static var page: Color { ThemeStore.shared.palette.page }
    static var pageDeep: Color { ThemeStore.shared.palette.pageDeep }
    static var surface1: Color { ThemeStore.shared.palette.surface1 }
    static var surface2: Color { ThemeStore.shared.palette.surface2 }
    static var line: Color { ThemeStore.shared.palette.line }
    static var text: Color { ThemeStore.shared.palette.text }
    static var text2: Color { ThemeStore.shared.palette.text2 }
    static var text3: Color { ThemeStore.shared.palette.text3 }
    static var title: Color { ThemeStore.shared.palette.title }
    static var accent: Color { ThemeStore.shared.palette.accent }
    static var gold: Color { ThemeStore.shared.palette.gold }
    static var win: Color { ThemeStore.shared.palette.win }
    static var loss: Color { ThemeStore.shared.palette.loss }
    static var info: Color { ThemeStore.shared.palette.info }
    static var violet: Color { ThemeStore.shared.palette.violet }
    static var paper: Color { ThemeStore.shared.palette.paper }
    static var paper2: Color { ThemeStore.shared.palette.paper2 }
    static var onPaper: Color { ThemeStore.shared.palette.onPaper }
    static var onPaper2: Color { ThemeStore.shared.palette.onPaper2 }

    // MARK: Shape

    static var outline: CGFloat { ThemeStore.shared.palette.outlineWidth }
    static let radiusSmall: CGFloat = 8
    static let radius: CGFloat = 12
    static let radiusLarge: CGFloat = 16

    // MARK: Type

    /// Page titles, the wordmark and big numerals: Grenze Gotisch.
    static func display(_ size: CGFloat) -> Font {
        .custom("Grenze Gotisch", size: size, relativeTo: .largeTitle).weight(.black)
    }

    /// Section and card titles: Grenze (roman capitals read better small).
    static func heading(_ size: CGFloat) -> Font {
        .custom("Grenze", size: size, relativeTo: .title3).weight(.heavy)
    }

    /// Everything else: Figtree. The variable font registers its named
    /// weights under their own names ("Figtree-Bold"), so pick by name.
    static func text(_ size: CGFloat, _ weight: Font.Weight = .regular, relativeTo style: Font.TextStyle = .body) -> Font {
        .custom(figtree(weight), size: size, relativeTo: style)
    }

    private static func figtree(_ weight: Font.Weight) -> String {
        switch weight {
        case .ultraLight, .thin, .light: return "Figtree-Light"
        case .medium: return "Figtree-Medium"
        case .semibold: return "Figtree-SemiBold"
        case .bold: return "Figtree-Bold"
        case .heavy: return "Figtree-ExtraBold"
        case .black: return "Figtree-Black"
        default: return "Figtree-Regular"
        }
    }

    /// Registers the bundled fonts (the site's own OFL files) once, at launch.
    static func registerFonts() {
        let names = ["figtree-latin-var-v1", "grenze-gotisch-latin-var-v1", "grenze-latin-800-v1"]
        let urls = names.compactMap { Bundle.main.url(forResource: $0, withExtension: "woff2") }
        CTFontManagerRegisterFontURLs(urls as CFArray, .process, true, nil)
    }
}

extension Color {
    init(hex: UInt32, opacity: Double = 1) {
        self.init(
            .sRGB,
            red: Double((hex >> 16) & 0xFF) / 255,
            green: Double((hex >> 8) & 0xFF) / 255,
            blue: Double(hex & 0xFF) / 255,
            opacity: opacity
        )
    }
}

// MARK: - Ink

/// A panel drawn the Inked Codex way: a fill, an ink outline and a hard ink
/// shadow offset down and to the right.
struct InkPanel: ViewModifier {
    var fill: Color = Theme.surface1
    var radius: CGFloat = Theme.radiusLarge
    var shadow: CGFloat = 4

    func body(content: Content) -> some View {
        let shape = RoundedRectangle(cornerRadius: radius, style: .continuous)
        let palette = ThemeStore.shared.palette
        if palette.hardShadow {
            content
                .background(shape.fill(fill))
                .overlay(shape.strokeBorder(palette.outlineColor, lineWidth: palette.outlineWidth))
                .background(shape.fill(palette.ink).offset(x: shadow, y: shadow))
        } else {
            content
                .background(shape.fill(fill))
                .overlay(shape.strokeBorder(palette.outlineColor, lineWidth: palette.outlineWidth))
                .shadow(color: .black.opacity(shadow > 1 ? 0.55 : 0.35), radius: shadow * 2.5, x: 0, y: shadow * 2)
        }
    }
}

extension View {
    func inkPanel(_ fill: Color = Theme.surface1, radius: CGFloat = Theme.radiusLarge, shadow: CGFloat = 4) -> some View {
        modifier(InkPanel(fill: fill, radius: radius, shadow: shadow))
    }

    /// The page color behind a navigation screen. On iOS 26 the large title
    /// sits inside the scroll area, so a plain background would cover it; the
    /// navigation container's own background never does.
    @ViewBuilder func pageBackground() -> some View {
        if #available(iOS 18.0, *) {
            containerBackground(Theme.page, for: .navigation)
        } else {
            background(Theme.page)
        }
    }

    /// Title lettering: gold with a hard ink shadow, like the site's headings.
    func inkTitle(_ color: Color = Theme.title, shadow: CGFloat = 3) -> some View {
        foregroundStyle(color)
            .shadow(color: Theme.ink, radius: 0, x: shadow, y: shadow)
    }
}

/// A pressable button style with the ink look: it sinks into its shadow.
struct InkButtonStyle: ButtonStyle {
    var fill: Color = Theme.accent
    var foreground: Color = Theme.ink

    func makeBody(configuration: Configuration) -> some View {
        let pressed = configuration.isPressed
        configuration.label
            .font(Theme.text(16, .heavy, relativeTo: .headline))
            .foregroundStyle(foreground)
            .padding(.horizontal, 18)
            .padding(.vertical, 12)
            .inkPanel(fill, radius: Theme.radius, shadow: pressed ? 1 : 4)
            .offset(x: pressed ? 3 : 0, y: pressed ? 3 : 0)
            .animation(.spring(response: 0.18, dampingFraction: 0.7), value: pressed)
            .sensoryFeedback(.impact(weight: .light), trigger: pressed) { _, isDown in isDown }
    }
}
