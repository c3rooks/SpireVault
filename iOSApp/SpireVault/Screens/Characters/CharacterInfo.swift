import Foundation

/// The codex text for each climber, bundled from the site's own
/// `Web/lib/character-info.js` (exported as `character-info.json`).
struct CharacterInfo: Decodable, Sendable {
    struct Mechanic: Decodable, Sendable, Hashable {
        let title: String
        let detail: String
    }

    struct Playstyle: Decodable, Sendable {
        let aggression: Int
        let complexity: Int
    }

    let name: String
    let tagline: String
    let role: String
    let difficulty: Int
    let summary: String
    let mechanics: [Mechanic]
    let archetypes: [String]
    let tips: [String]
    let playstyle: Playstyle

    var isRated: Bool { playstyle.aggression > 0 || playstyle.complexity > 0 }

    static let all: [String: CharacterInfo] = {
        guard let url = Bundle.main.url(forResource: "character-info", withExtension: "json"),
              let data = try? Data(contentsOf: url),
              let decoded = try? JSONDecoder().decode([String: CharacterInfo].self, from: data)
        else { return [:] }
        return decoded
    }()

    static func of(_ key: String) -> CharacterInfo? {
        all[key.trimmingCharacters(in: .whitespaces).lowercased()]
    }
}
