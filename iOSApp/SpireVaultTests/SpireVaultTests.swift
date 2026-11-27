import Foundation
import Testing
@testable import SpireVault

@Suite("Session hand-over")
struct SessionTests {
    @Test("A real session from the page is kept")
    func acceptsRealSession() {
        let session = PlayerSession(steamID: "76561198000000001", persona: "c3rooks", token: "abcdEFGH1234_-xyz") // gitleaks:allow (a made-up test token)
        #expect(session?.steamID == "76561198000000001")
    }

    @Test("The cookie stand-in, bad Steam IDs and odd tokens are refused",
          arguments: [
              ("76561198000000001", "__cookie__"),
              ("7656119800000000", "abcdEFGH1234_-xyz"),
              ("7656119800000000x", "abcdEFGH1234_-xyz"),
              ("76561198000000001", "short"),
              ("76561198000000001", "has spaces in it!!"),
          ])
    func refusesBadSessions(steamID: String, token: String) {
        #expect(PlayerSession(steamID: steamID, persona: "x", token: token) == nil)
    }
}

@Suite("Where a tapped ping goes")
struct RouterTests {
    /// The app's own origin (production, or a Debug build's local test stack).
    private func onOrigin(_ path: String) -> String {
        AppConfig.webOrigin.absoluteString.trimmingCharacters(in: CharacterSet(charactersIn: "/")) + path
    }

    @Test("Party and co-op paths open on the app's own origin")
    func inAppPaths() {
        #expect(AppRouter.url(forPath: "/party/0123abcd")?.absoluteString == onOrigin("/party/0123abcd"))
        #expect(AppRouter.url(forPath: "/coop")?.absoluteString == onOrigin("/coop"))
        #expect(AppConfig.productionOrigin.absoluteString == "https://app.spirevault.app")
    }

    @Test("A ping can never send the web view to another site",
          arguments: ["https://evil.example/", "//evil.example/x", "javascript:alert(1)", "party", "/x\"onload=1"])
    func refusesOtherSites(path: String) {
        #expect(AppRouter.url(forPath: path) == nil)
    }
}

@Suite("Pings")
struct PingTests {
    @Test("Apple's token bytes become lowercase hex")
    func tokenHex() {
        #expect(PushRegistrar.hex(Data([0x00, 0xAB, 0x10, 0xFF])) == "00ab10ff")
    }

    @Test("The buttons map to the Worker's party steps")
    func actions() {
        #expect(PingAction.onMyWay.serverAction == "omw")
        #expect(PingAction.pass.serverAction == "leave")
        #expect(PingAction(rawValue: "OMW") == .onMyWay)
    }
}
