import Foundation

/// The Worker, through the web app's `/api` proxy, with the player's session
/// as a Bearer token. Every native screen's server call goes through here.
enum API {
    enum Failure: Error, Equatable, Sendable {
        case signedOut
        case server(status: Int, code: String?)
        case network
        case unreadable
    }

    private struct ErrorReply: Decodable { let error: String? }

    /// GET or send JSON, decode the reply. A 401 means the session ended.
    static func call<T: Decodable & Sendable>(
        _ method: String,
        _ path: String,
        body: [String: any Sendable]? = nil,
        as type: T.Type = T.self
    ) async throws(Failure) -> T {
        let data = try await raw(method, path, body: body)
        do {
            return try JSONDecoder().decode(T.self, from: data)
        } catch {
            throw .unreadable
        }
    }

    /// The reply's bytes, for callers that keep them (the run cache).
    static func raw(_ method: String, _ path: String, body: [String: any Sendable]? = nil) async throws(Failure) -> Data {
        guard let session = SessionStore.load() else { throw .signedOut }
        // The path may carry a query ("coop/play?visible=1").
        let root = AppConfig.apiBase.absoluteString
        guard let base = URL(string: root.hasSuffix("/") ? root : root + "/"),
              let url = URL(string: path, relativeTo: base)?.absoluteURL
        else { throw .unreadable }
        var request = URLRequest(url: url)
        request.httpMethod = method
        request.timeoutInterval = 20
        request.cachePolicy = .reloadIgnoringLocalCacheData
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
        guard (200..<300).contains(status) else {
            throw .server(status: status, code: (try? JSONDecoder().decode(ErrorReply.self, from: data))?.error)
        }
        return data
    }
}
