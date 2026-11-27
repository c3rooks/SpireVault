import SwiftUI

/// The bar across the top of every tab, as on the site: the crest and the
/// SpireVault wordmark on the left, the signed-in player on the right.
struct AppTopBar: View {
    @Environment(AppModel.self) private var app

    var body: some View {
        HStack(spacing: 10) {
            Image("Crest")
                .resizable()
                .scaledToFit()
                .frame(width: 30, height: 36)
                .shadow(color: Theme.ink, radius: 0, x: 2, y: 2)
                .accessibilityHidden(true)
            Text("SpireVault")
                .font(Theme.display(27))
                .inkTitle(shadow: 2)
                .lineLimit(1)
                .fixedSize()
                .accessibilityAddTraits(.isHeader)
            Spacer(minLength: 8)
            if app.isGuest {
                Button { Task { await app.signIn() } } label: {
                    Label("Sign in with Steam", systemImage: "person.crop.circle.badge.checkmark")
                        .font(Theme.text(14, .heavy)).foregroundStyle(Theme.ink)
                        .padding(.horizontal, 12).frame(height: 38)
                }
                .buttonStyle(InkSquareStyle(fill: Theme.accent))
            }
            if let player = app.player {
                HStack(spacing: 8) {
                    avatar(player)
                    Text(player.persona)
                        .font(Theme.text(15, .bold))
                        .foregroundStyle(Theme.text)
                        .lineLimit(1)
                        .truncationMode(.tail)
                        .frame(maxWidth: 84, alignment: .leading)
                }
                .accessibilityElement(children: .combine)
                Button { app.askSignOut = true } label: {
                    Text("Sign out")
                        .font(Theme.text(14, .heavy))
                        .foregroundStyle(Theme.text)
                        .padding(.horizontal, 12)
                        .frame(height: 36)
                }
                .buttonStyle(InkSquareStyle(fill: Theme.surface2))
            }
        }
        .padding(.horizontal, 14)
        .padding(.vertical, 10)
        .background(Theme.pageDeep.ignoresSafeArea(edges: .top))
        .overlay(alignment: .bottom) { Rectangle().fill(Theme.ink).frame(height: Theme.outline) }
    }

    private func avatar(_ player: PlayerSession) -> some View {
        ArtImage([player.avatar.flatMap(URL.init(string:))], contentMode: .fill)
            .background {
                ZStack {
                    Theme.surface2
                    Text(String(player.persona.prefix(1)).uppercased()).font(Theme.heading(16)).foregroundStyle(Theme.gold)
                }
            }
            .frame(width: 30, height: 30)
            .clipShape(Circle())
            .overlay(Circle().strokeBorder(Theme.ink, lineWidth: Theme.outline))
            .overlay(alignment: .bottomTrailing) {
                Circle().fill(Theme.win).frame(width: 10, height: 10)
                    .overlay(Circle().strokeBorder(Theme.pageDeep, lineWidth: 2))
                    .offset(x: 2, y: 2)
            }
    }
}
