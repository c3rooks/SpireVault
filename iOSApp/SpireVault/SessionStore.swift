import Foundation
import Security

/// The signed-in player: the Steam sign-in's result (`SteamSignIn`).
///
/// Every server call carries the token as a Bearer header, and a ping's
/// buttons (On my way / Pass) use it with the app closed. It lives in the
/// Keychain, never in UserDefaults.
struct PlayerSession: Codable, Equatable, Sendable {
    let steamID: String
    let persona: String
    let token: String
    /// Steam's avatar picture (https), when Steam gave one.
    let avatar: String?

    /// Same rules the page uses before it hands a session over: a 17-digit
    /// Steam ID and a real token (never the cookie stand-in).
    init?(steamID: String, persona: String, token: String, avatar: String? = nil) {
        guard PlayerSession.isSteamID(steamID),
              token != "__cookie__", (16...128).contains(token.count),
              token.allSatisfy({ $0.isLetter || $0.isNumber || $0 == "-" || $0 == "_" })
        else { return nil }
        self.steamID = steamID
        self.persona = String(persona.prefix(64))
        self.token = token
        self.avatar = avatar.flatMap { URL(string: $0)?.scheme == "https" ? $0 : nil }
    }

    /// 17 digits. Debug builds also take the local test Worker's sandbox
    /// players ("local-mako"); Release builds never do.
    static func isSteamID(_ id: String) -> Bool {
        if id.count == 17, id.allSatisfy(\.isNumber) { return true }
        #if DEBUG
        return id.hasPrefix("local-") && id.count <= 32 && id.dropFirst(6).allSatisfy { $0.isLetter }
        #else
        return false
        #endif
    }
}

/// Keychain storage for the session, plus this phone's id in the player's
/// Devices list (not secret, so it lives in UserDefaults).
enum SessionStore {
    private static let service = "com.coreycrooks.spirevault.session"
    private static let account = "player"
    private static let deviceKey = "coop.deviceId"

    static func load() -> PlayerSession? {
        var query = baseQuery()
        query[kSecReturnData as String] = true
        query[kSecMatchLimit as String] = kSecMatchLimitOne
        var item: CFTypeRef?
        guard SecItemCopyMatching(query as CFDictionary, &item) == errSecSuccess,
              let data = item as? Data
        else { return nil }
        return try? JSONDecoder().decode(PlayerSession.self, from: data)
    }

    static func save(_ session: PlayerSession) {
        guard let data = try? JSONEncoder().encode(session) else { return }
        let update: [String: Any] = [kSecValueData as String: data]
        let status = SecItemUpdate(baseQuery() as CFDictionary, update as CFDictionary)
        if status == errSecItemNotFound {
            var add = baseQuery()
            add[kSecValueData as String] = data
            add[kSecAttrAccessible as String] = kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly
            SecItemAdd(add as CFDictionary, nil)
        }
    }

    /// Signed out: forget the session and this phone's device id.
    static func clear() {
        SecItemDelete(baseQuery() as CFDictionary)
        UserDefaults.standard.removeObject(forKey: deviceKey)
    }

    static var deviceID: String? {
        get { UserDefaults.standard.string(forKey: deviceKey) }
        set { UserDefaults.standard.set(newValue, forKey: deviceKey) }
    }

    private static func baseQuery() -> [String: Any] {
        [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: service,
            kSecAttrAccount as String: account,
        ]
    }
}
