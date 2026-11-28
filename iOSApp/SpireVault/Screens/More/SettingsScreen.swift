import SwiftUI

/// Settings: your look, your climbs on this phone, and your account. The
/// save-folder controls stay on the computer (a phone has no save folder).
struct SettingsScreen: View {
    @Environment(AppModel.self) private var app
    @State private var confirmSignOut = false
    @State private var confirmClear = false
    @State private var confirmDelete = false
    @State private var note: String?

    var body: some View {
        TabPage(title: "Settings", subtitle: "Save data, preferences, account.", header: .title, pushed: true) {
            VStack(spacing: 22) {
                panel(symbol: "paintpalette.fill", color: Theme.violet, title: "Appearance", sub: "Pick a theme. It's saved on this phone.") {
                    ThemePicker()
                }
                panel(symbol: "folder.fill", color: Theme.info, title: "Save data", sub: "Your climbs come from your Steam copy, which SpireVault on your computer keeps up to date.") {
                    VStack(alignment: .leading, spacing: 12) {
                        HStack(spacing: 12) {
                            tile("Climbs here", Stats.plural(app.runs.runs.count, "run"))
                            tile("Last checked", app.runs.lastPulledAt.map { $0.formatted(.relative(presentation: .named)) } ?? "Not yet")
                        }
                        HStack(spacing: 10) {
                            Button { Task { await app.runs.pull() } } label: {
                                Label("Refresh now", systemImage: "arrow.clockwise").font(Theme.text(15, .heavy)).foregroundStyle(Theme.ink)
                                    .frame(maxWidth: .infinity, minHeight: 46)
                            }
                            .buttonStyle(InkSquareStyle(fill: Theme.accent))
                        }
                        HStack(spacing: 10) {
                            exportButton("Export JSON", symbol: "arrow.down.to.line") { RunExport.json(app.runs.runs) }
                            exportButton("Export CSV", symbol: "doc") { RunExport.csv(app.runs.runs) }
                        }
                        Button { confirmClear = true } label: {
                            Text("Clear the copy on this phone").font(Theme.text(14, .heavy)).foregroundStyle(Theme.loss)
                                .frame(maxWidth: .infinity, minHeight: 40)
                        }
                        .buttonStyle(.plain)
                        Text("Clearing only forgets the climbs saved on this phone. Your account keeps them, and they come back on the next refresh.")
                            .font(Theme.text(12)).foregroundStyle(Theme.text3)
                    }
                }
                panel(symbol: "person.fill", color: Theme.gold, title: "Account",
                      sub: app.isGuest ? "Signed out. Sign in with Steam to enable cross-device sync, the co\u{2011}op feed, community highlights and beta features." : "Signed in with Steam. Your runs sync across devices.") {
                    VStack(alignment: .leading, spacing: 12) {
                        if app.isGuest {
                            Button { Task { await app.signIn() } } label: { Text("Sign in with Steam").frame(maxWidth: .infinity) }
                                .buttonStyle(InkButtonStyle())
                        }
                        if let player = app.player {
                            HStack(spacing: 12) {
                                ArtImage([player.avatar.flatMap(URL.init(string:))], contentMode: .fill)
                                    .background { ZStack { Theme.surface2; Image("Crest").resizable().scaledToFit().padding(4) } }
                                    .frame(width: 44, height: 44).clipShape(Circle())
                                    .overlay(Circle().strokeBorder(Theme.ink, lineWidth: Theme.outline))
                                VStack(alignment: .leading, spacing: 2) {
                                    Text(player.persona).font(Theme.text(16, .heavy)).foregroundStyle(Theme.text)
                                    Text("Steam ID \(player.steamID)").font(Theme.text(12)).foregroundStyle(Theme.text3).textSelection(.enabled)
                                }
                                Spacer()
                                Button { confirmSignOut = true } label: {
                                    Text("Sign out").font(Theme.text(14, .heavy)).foregroundStyle(Theme.text).padding(.horizontal, 14).frame(height: 40)
                                }
                                .buttonStyle(InkSquareStyle(fill: Theme.surface2))
                            }
                            DashedRule().padding(.vertical, 4)
                            Button { confirmDelete = true } label: {
                                HStack(spacing: 8) {
                                    if app.deleting { ProgressView().tint(Theme.loss) }
                                    Text("Delete my SpireVault data").font(Theme.text(15, .heavy))
                                }
                                .foregroundStyle(Theme.loss)
                                .frame(maxWidth: .infinity, minHeight: 44)
                                .overlay(RoundedRectangle(cornerRadius: Theme.radius, style: .continuous).strokeBorder(Theme.loss.opacity(0.7), lineWidth: 1.5))
                            }
                            .buttonStyle(.plain)
                            .disabled(app.deleting)
                            Text("Deletes your synced runs, the highlights you shared, your co-op devices and search, and signs this phone out. Your Steam account and your save files are not touched.")
                                .font(Theme.text(12)).foregroundStyle(Theme.text3)
                        }
                    }
                }
                panel(symbol: "info.circle.fill", color: Theme.text2, title: "About", sub: "SpireVault \(AppConfig.version). Free and fan-made. Not affiliated with Mega Crit Games.") {
                    VStack(alignment: .leading, spacing: 10) {
                        link("SpireVault on the web", "https://app.spirevault.app")
                        link("Marketing site", "https://spirevault.app")
                        link("Privacy policy", "https://spirevault.app/app-privacy")
                    }
                }
            }
        }
        .confirmationDialog("Sign out of SpireVault on this phone?", isPresented: $confirmSignOut, titleVisibility: .visible) {
            Button("Sign out", role: .destructive) { Task { await app.signOut() } }
        } message: { Text("Your other devices stay signed in.") }
        .alert("Delete your SpireVault data?", isPresented: $confirmDelete) {
            Button("Delete", role: .destructive) {
                Task { if let failure = await app.deleteAccount() { note = failure } }
            }
            Button("Cancel", role: .cancel) {}
        } message: {
            Text("Your synced runs, shared highlights and co-op devices are deleted from SpireVault's server, and this phone is signed out. This can't be undone. Sign out on your computer too: while SpireVault there is signed in, it sends your runs again. Your Steam account and save files stay as they are.")
        }
        .confirmationDialog("Clear the climbs saved on this phone?", isPresented: $confirmClear, titleVisibility: .visible) {
            Button("Clear and download again", role: .destructive) {
                Task {
                    await app.runs.clearAndReload()
                    note = "Cleared. Your climbs came back from your account."
                }
            }
        } message: { Text("Your account keeps every climb.") }
        .overlay(alignment: .bottom) { ToastView(text: $note) }
    }

    private func panel<Body: View>(symbol: String, color: Color, title: String, sub: String, @ViewBuilder body: () -> Body) -> some View {
        VStack(alignment: .leading, spacing: 16) {
            HStack(alignment: .top, spacing: 14) {
                Image(systemName: symbol).font(.system(size: 18, weight: .bold)).foregroundStyle(Theme.ink)
                    .frame(width: 44, height: 44).background(Circle().fill(color))
                    .overlay(Circle().strokeBorder(Theme.ink, lineWidth: Theme.outline))
                VStack(alignment: .leading, spacing: 3) {
                    Text(title).font(Theme.heading(22)).foregroundStyle(Theme.text)
                    Text(sub).font(Theme.text(14)).foregroundStyle(Theme.text2).fixedSize(horizontal: false, vertical: true)
                }
            }
            body()
        }
        .padding(18)
        .frame(maxWidth: .infinity, alignment: .leading)
        .inkPanel()
    }

    private func tile(_ label: String, _ value: String) -> some View {
        VStack(alignment: .leading, spacing: 6) {
            Text(label.uppercased()).font(Theme.text(11, .heavy)).tracking(1.4).foregroundStyle(Theme.text2)
            Text(value).font(Theme.display(22)).foregroundStyle(Theme.text).lineLimit(1).minimumScaleFactor(0.7)
        }
        .padding(14)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(RoundedRectangle(cornerRadius: Theme.radius, style: .continuous).fill(Theme.pageDeep))
    }

    private func exportButton(_ title: String, symbol: String, file: @escaping () -> URL?) -> some View {
        Button {
            if let url = file() { Presenter.share([url]) } else { note = "Couldn't make the file. Try again." }
        } label: {
            Label(title, systemImage: symbol).font(Theme.text(14, .heavy)).foregroundStyle(Theme.text)
                .frame(maxWidth: .infinity, minHeight: 44)
        }
        .buttonStyle(InkSquareStyle(fill: Theme.surface2))
        .disabled(app.runs.runs.isEmpty)
    }

    private func link(_ title: String, _ url: String) -> some View {
        Link(destination: URL(string: url)!) {
            HStack {
                Text(title).font(Theme.text(15, .semibold)).foregroundStyle(Theme.text)
                Spacer()
                Image(systemName: "arrow.up.right").font(.system(size: 12, weight: .heavy)).foregroundStyle(Theme.text2)
            }
        }
    }
}
