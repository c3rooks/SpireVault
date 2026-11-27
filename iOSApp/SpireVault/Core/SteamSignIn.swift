import AuthenticationServices
import UIKit

/// Sign in with Steam in Apple's sign-in sheet.
///
/// The sheet opens the Worker's `/auth/steam/start`, the player signs in on
/// Steam's own page, and the Worker sends the sheet to
/// `thevault://auth?steamid=…&persona=…&avatar=…&session=…&nonce=…`
/// (the return the Worker already allows for the Mac app). The sheet catches
/// that address itself, so no other app can receive it, and the nonce proves
/// the answer belongs to this attempt.
@MainActor
final class SteamSignIn: NSObject, ASWebAuthenticationPresentationContextProviding {
    enum Failure: Error, Equatable {
        case cancelled
        case refused
    }

    static let callbackScheme = "thevault"
    private var session: ASWebAuthenticationSession?

    func signIn() async throws(Failure) -> PlayerSession {
        let nonce = UUID().uuidString.replacingOccurrences(of: "-", with: "").lowercased()
        var start = URLComponents(url: AppConfig.apiBase.appendingPathComponent("auth/steam/start"), resolvingAgainstBaseURL: false)
        start?.queryItems = [
            URLQueryItem(name: "return", value: "\(Self.callbackScheme)://auth"),
            URLQueryItem(name: "nonce", value: nonce),
        ]
        guard let url = start?.url else { throw .refused }

        let answer: URL
        do {
            answer = try await withCheckedThrowingContinuation { continuation in
                let handler: @Sendable (URL?, Error?) -> Void = { url, error in
                    if let url { continuation.resume(returning: url) } else { continuation.resume(throwing: error ?? Failure.refused) }
                }
                let sheet: ASWebAuthenticationSession
                if #available(iOS 17.4, *) {
                    sheet = ASWebAuthenticationSession(url: url, callback: .customScheme(Self.callbackScheme), completionHandler: handler)
                } else {
                    sheet = ASWebAuthenticationSession(url: url, callbackURLScheme: Self.callbackScheme, completionHandler: handler)
                }
                sheet.presentationContextProvider = self
                // Steam's page keeps its own sign-in cookie, so a returning player taps once.
                sheet.prefersEphemeralWebBrowserSession = false
                self.session = sheet
                sheet.start()
            }
        } catch let error as ASWebAuthenticationSessionError where error.code == .canceledLogin {
            throw .cancelled
        } catch {
            throw .refused
        }
        session = nil
        return try Self.session(from: answer, nonce: nonce)
    }

    /// Reads the Worker's answer. Anything unexpected is refused.
    static func session(from url: URL, nonce: String) throws(Failure) -> PlayerSession {
        guard url.scheme == callbackScheme, url.host == "auth",
              let items = URLComponents(url: url, resolvingAgainstBaseURL: false)?.queryItems
        else { throw .refused }
        func value(_ name: String) -> String? { items.first { $0.name == name }?.value }
        guard value("nonce") == nonce,
              let steamID = value("steamid"), let token = value("session"),
              let player = PlayerSession(steamID: steamID, persona: value("persona") ?? "Steam player", token: token, avatar: value("avatar"))
        else { throw .refused }
        return player
    }

    func presentationAnchor(for session: ASWebAuthenticationSession) -> ASPresentationAnchor {
        UIApplication.shared.connectedScenes
            .compactMap { ($0 as? UIWindowScene)?.keyWindow }
            .first ?? ASPresentationAnchor()
    }
}
