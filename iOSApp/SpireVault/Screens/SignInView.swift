import SwiftUI

/// The first screen for a signed-out player.
struct SignInView: View {
    @Environment(AppModel.self) private var app

    var body: some View {
        VStack(spacing: 0) {
            Spacer()
            Image("Crest")
                .resizable()
                .scaledToFit()
                .frame(width: 132, height: 132)
                .shadow(color: Theme.ink, radius: 0, x: 4, y: 4)
                .accessibilityHidden(true)
            Text("SpireVault")
                .font(Theme.display(52))
                .inkTitle()
                .padding(.top, 18)
            Text("Your Slay the Spire 2 climbs, streaks and co\u{2011}op, on your phone.")
                .font(Theme.text(17, .medium))
                .foregroundStyle(Theme.text2)
                .multilineTextAlignment(.center)
                .padding(.horizontal, 32)
                .padding(.top, 8)
            Spacer()
            VStack(spacing: 14) {
                Button {
                    Task { await app.signIn() }
                } label: {
                    HStack(spacing: 10) {
                        if app.signingIn { ProgressView().tint(Theme.ink) }
                        Text("Sign in with Steam")
                    }
                    .frame(maxWidth: .infinity)
                }
                .buttonStyle(InkButtonStyle())
                .disabled(app.signingIn)

                Button { app.lookAround() } label: {
                    Text("Look around with sample climbs")
                        .font(Theme.text(15, .heavy)).foregroundStyle(Theme.text)
                        .frame(maxWidth: .infinity, minHeight: 46)
                }
                .buttonStyle(InkSquareStyle(fill: Theme.surface2))

                if let error = app.signInError {
                    Text(error).font(Theme.text(14, .semibold)).foregroundStyle(Theme.loss)
                }
                Text("Steam tells SpireVault who you are. Your Steam password never reaches us.")
                    .font(Theme.text(13))
                    .foregroundStyle(Theme.text3)
                    .multilineTextAlignment(.center)
            }
            .padding(.horizontal, 24)
            .padding(.bottom, 28)
            Text("Fan-made. Not affiliated with Mega Crit.")
                .font(Theme.text(12))
                .foregroundStyle(Theme.text3)
                .padding(.bottom, 12)
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .background(Theme.page.ignoresSafeArea())
    }
}
