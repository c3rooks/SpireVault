import Foundation
import UIKit

/// The few Worker calls the app makes itself (everything else is the web
/// page's). Each one carries the player's session as a Bearer token.
///
///   POST   /coop/play/devices/apns  this phone turns its pings on
///   DELETE /coop/play/devices/:id   this phone turns its pings off
///   POST   /coop/play/action        On my way / Pass, from a ping's button
@MainActor
enum CoopAPI {
    enum Failure: Error, Equatable {
        case signedOut
        case server(status: Int, code: String?)
        case network
    }

    struct DeviceReply: Decodable, Sendable {
        let ok: Bool
        let deviceId: String?
        let pushOn: Bool?
        let error: String?
    }

    /// Hand the Worker this phone's Apple device token.
    static func registerDevice(token: String, branch: String, looking: Bool) async throws(Failure) -> DeviceReply {
        let body: [String: Any] = [
            "token": token,
            "env": AppConfig.apnsEnvironment,
            "model": DeviceModel.current,
            "branch": branch == "beta" ? "beta" : "stable",
            "looking": looking,
        ]
        return try await send("POST", "coop/play/devices/apns", body: body)
    }

    /// Forget this phone (other devices keep their pings).
    static func removeDevice(id: String) async throws(Failure) -> DeviceReply {
        try await send("DELETE", "coop/play/devices/\(id)", body: nil)
    }

    /// A party step from a ping's button. `visible: false`: tapping a button
    /// on the lock screen is not the player looking at the page.
    static func partyStep(_ action: PingAction) async throws(Failure) {
        let _: DeviceReply = try await send("POST", "coop/play/action", body: ["action": action.serverAction, "visible": false])
    }

    private static func send<T: Decodable>(_ method: String, _ path: String, body: [String: Any]?) async throws(Failure) -> T {
        guard let session = SessionStore.load() else { throw .signedOut }
        var request = URLRequest(url: AppConfig.apiBase.appendingPathComponent(path))
        request.httpMethod = method
        request.timeoutInterval = 15
        request.setValue("Bearer \(session.token)", forHTTPHeaderField: "Authorization")
        request.setValue("SpireVault-iOS/\(AppConfig.version)", forHTTPHeaderField: "User-Agent")
        if let body {
            request.setValue("application/json", forHTTPHeaderField: "Content-Type")
            request.httpBody = try? JSONSerialization.data(withJSONObject: body)
        }
        let data: Data
        let response: URLResponse
        do {
            (data, response) = try await URLSession.shared.data(for: request)
        } catch {
            throw .network
        }
        let status = (response as? HTTPURLResponse)?.statusCode ?? 0
        if status == 401 { throw .signedOut }
        guard (200..<300).contains(status), let decoded = try? JSONDecoder().decode(T.self, from: data) else {
            let code = (try? JSONDecoder().decode(DeviceReply.self, from: data))?.error
            throw .server(status: status, code: code)
        }
        return decoded
    }
}

/// The buttons on "Party found!" (category COOP_MATCHED).
enum PingAction: String, CaseIterable, Sendable {
    case onMyWay = "OMW"
    case pass = "PASS"

    /// The Worker's name for the step (Backend coop-play-core.ts PlayAction).
    var serverAction: String {
        switch self {
        case .onMyWay: "omw"
        case .pass: "leave"
        }
    }
}

enum DeviceModel {
    /// "iPhone" or "iPad", for the Devices list ("SpireVault app on iPhone").
    @MainActor static var current: String {
        UIDevice.current.userInterfaceIdiom == .pad ? "iPad" : "iPhone"
    }
}
