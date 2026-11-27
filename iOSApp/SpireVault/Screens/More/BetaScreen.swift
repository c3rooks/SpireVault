import SwiftUI

/// Beta: in the app it is the Look card and where Run Coach lives (the site
/// leaves Run Coach off phones: it floats over the game on a computer).
struct BetaScreen: View {
    @Environment(AppModel.self) private var app

    var body: some View {
        TabPage(title: "Beta features", subtitle: "Experimental tools — your feedback shapes what ships.", header: .title, pushed: true) {
            if app.isGuest {
                LockedPanel(eyebrow: "Beta · signed-in players", title: "Sign in to try beta features",
                            text: "Run Coach and other early features are for signed\u{2011}in players.")
            } else {
                card
            }
        }
    }

    private var card: some View {
            VStack(alignment: .leading, spacing: 14) {
                HStack(alignment: .top, spacing: 14) {
                    Image(systemName: "sparkle").font(.system(size: 18, weight: .black)).foregroundStyle(Theme.ink)
                        .frame(width: 44, height: 44).background(Circle().fill(Theme.gold))
                        .overlay(Circle().strokeBorder(Theme.ink, lineWidth: Theme.outline))
                    VStack(alignment: .leading, spacing: 6) {
                        Text("Look: new").font(Theme.heading(22)).foregroundStyle(Theme.text)
                        Text("You're on the new look, drawn natively for iPhone. If something looks off, tell me.")
                            .font(Theme.text(15)).foregroundStyle(Theme.text2).fixedSize(horizontal: false, vertical: true)
                    }
                }
                NavigationLink {
                    NewsScreen(selectID: "015")
                } label: {
                    Text("What's new").font(Theme.text(15, .heavy)).foregroundStyle(Theme.text)
                        .padding(.horizontal, 16).frame(height: 44)
                        .inkPanel(Theme.surface2, radius: Theme.radiusSmall + 2, shadow: 3)
                }
                .buttonStyle(PressableCard())
                Link(destination: URL(string: "https://github.com/c3rooks/SpireVault/issues/new")!) {
                    Text("Report an issue →").font(Theme.text(15, .heavy)).foregroundStyle(Theme.accent)
                }
                DashedRule()
                Text("Run Coach floats over Slay the Spire 2 while you play, so it lives on your computer: in Chrome, Edge, Brave, Opera or Arc, or in the SpireVault Mac app.")
                    .font(Theme.text(14)).foregroundStyle(Theme.text3).fixedSize(horizontal: false, vertical: true)
            }
            .padding(18)
            .frame(maxWidth: .infinity, alignment: .leading)
            .inkPanel()
    }
}
