import AppKit
import SwiftUI

/// The setup window: a crest header on SpireVault's night indigo, then two
/// steps. Step 1 shows Safari's real answer (on or off); step 2 cannot be
/// read from here, so it stays an instruction with one button.
struct SetupView: View {
    @StateObject private var setup = SafariSetup()

    private static let plateTop = Color(red: 0x2A / 255, green: 0x21 / 255, blue: 0x63 / 255)
    private static let plateBottom = Color(red: 0x12 / 255, green: 0x0C / 255, blue: 0x2C / 255)

    var body: some View {
        VStack(spacing: 0) {
            header
            VStack(alignment: .leading, spacing: 18) {
                StepRow(
                    number: 1,
                    title: "Turn it on in Safari",
                    detail: stepOneDetail,
                    isDone: setup.state == .on
                ) {
                    if setup.state != .on {
                        Button("Open Safari Settings…", action: setup.openSafariSettings)
                            .buttonStyle(.borderedProminent)
                            .controlSize(.large)
                    }
                }
                StepRow(
                    number: 2,
                    title: "Allow it on SpireVault",
                    detail: "In Safari, click SpireVault Sync in the toolbar, or in the page menu at the left of the address bar, then Always Allow on This Website.",
                    isDone: false
                ) {
                    if setup.state == .on {
                        Button("Open SpireVault in Safari", action: setup.openSpireVault)
                            .buttonStyle(.borderedProminent)
                            .controlSize(.large)
                    } else {
                        Button("Open SpireVault in Safari", action: setup.openSpireVault)
                            .controlSize(.large)
                    }
                }
            }
            .padding(.horizontal, 28)
            .padding(.top, 24)
            .padding(.bottom, 20)
            if SafariSetup.isTestBuild && setup.state != .on {
                testBuildNote
                    .padding(.horizontal, 28)
                    .padding(.bottom, 18)
            }
            Divider()
            footer
        }
        .frame(width: 440)
        .background(Color(nsColor: .windowBackgroundColor))
        .onAppear(perform: setup.refresh)
        .onReceive(NotificationCenter.default.publisher(for: NSApplication.didBecomeActiveNotification)) { _ in
            setup.refresh()
        }
    }

    private var stepOneDetail: String {
        switch setup.state {
        case .on: return "On in Safari."
        case .checking: return "Checking Safari…"
        case .off: return "In Safari’s Extensions settings, turn on SpireVault Sync."
        case .unknown: return "Safari hasn’t picked it up yet. Quit Safari, open it again, then turn on SpireVault Sync in its Extensions settings."
        }
    }

    private var header: some View {
        VStack(spacing: 10) {
            Image("Crest")
                .resizable()
                .interpolation(.high)
                .aspectRatio(contentMode: .fit)
                .frame(height: 72)
                .shadow(color: .black.opacity(0.45), radius: 10, y: 4)
            Text("SpireVault Sync")
                .font(.system(size: 22, weight: .bold, design: .serif))
                .foregroundStyle(.white)
            Text("Your new runs show up in SpireVault by themselves.")
                .font(.callout)
                .foregroundStyle(.white.opacity(0.78))
                .multilineTextAlignment(.center)
                .fixedSize(horizontal: false, vertical: true)
        }
        .padding(.top, 36)
        .padding(.bottom, 22)
        .padding(.horizontal, 36)
        .frame(maxWidth: .infinity)
        .background(
            RadialGradient(
                colors: [Self.plateTop, Self.plateBottom],
                center: UnitPoint(x: 0.5, y: 0.35),
                startRadius: 10,
                endRadius: 320
            )
        )
    }

    /// Only in a Debug build: Safari hides an extension that isn't notarized
    /// until its Developer settings allow unsigned ones, and forgets that each
    /// time it quits. Players get the notarized build and never see this.
    private var testBuildNote: some View {
        HStack(alignment: .firstTextBaseline, spacing: 8) {
            Image(systemName: "hammer.fill")
                .foregroundStyle(.orange)
                .imageScale(.small)
            Text("Test build: Safari shows it only after Safari > Settings > Developer > Allow unsigned extensions is on (Safari turns that off every time it quits). Open SpireVault goes to \(SafariSetup.appURL.absoluteString).")
                .font(.footnote)
                .foregroundStyle(.secondary)
                .fixedSize(horizontal: false, vertical: true)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }

    private var footer: some View {
        HStack(alignment: .center, spacing: 12) {
            Image(systemName: "lock.fill")
                .foregroundStyle(.secondary)
                .imageScale(.small)
            Text("Reads your Slay the Spire 2 save folder. Never changes it, and reads nothing else.")
                .font(.footnote)
                .foregroundStyle(.secondary)
                .fixedSize(horizontal: false, vertical: true)
            Spacer(minLength: 8)
            // The window has no title bar to look for: closing it is right here.
            // Runs keep syncing without the app open.
            Button("Done") { NSApp.keyWindow?.performClose(nil) }
                .keyboardShortcut(.cancelAction)
                .controlSize(.large)
        }
        .padding(.horizontal, 28)
        .padding(.vertical, 14)
        .frame(maxWidth: .infinity, alignment: .leading)
    }
}

/// One numbered step. Its badge turns into a green check when the step is done.
private struct StepRow<Action: View>: View {
    let number: Int
    let title: String
    let detail: String
    let isDone: Bool
    @ViewBuilder let action: () -> Action

    var body: some View {
        HStack(alignment: .top, spacing: 14) {
            ZStack {
                Circle()
                    .fill(isDone ? Color.green : Color.accentColor.opacity(0.14))
                if isDone {
                    Image(systemName: "checkmark")
                        .font(.system(size: 12, weight: .bold))
                        .foregroundStyle(.white)
                } else {
                    Text("\(number)")
                        .font(.system(size: 13, weight: .semibold, design: .rounded))
                        .foregroundStyle(Color.accentColor)
                }
            }
            .frame(width: 26, height: 26)
            .accessibilityHidden(true)

            VStack(alignment: .leading, spacing: 6) {
                Text(title)
                    .font(.headline)
                Text(detail)
                    .font(.subheadline)
                    .foregroundStyle(isDone ? Color.green : Color.secondary)
                    .fixedSize(horizontal: false, vertical: true)
                action()
                    .padding(.top, 4)
            }
            Spacer(minLength: 0)
        }
        .accessibilityElement(children: .contain)
        .accessibilityLabel("Step \(number): \(title). \(detail)")
    }
}

#Preview {
    SetupView()
}
