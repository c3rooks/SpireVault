import SwiftUI

/// Display names, colors and art for characters and relics, matching the site
/// (script.js prettifyCharacterName, relicLabel, relicImageSrc; tokens.css).
enum Names {
    /// The six climbers in the order the site lists them.
    static let roster = ["ironclad", "silent", "defect", "regent", "necrobinder", "fool"]

    static func character(_ key: String) -> String {
        switch key.lowercased() {
        case "ironclad": return "Ironclad"
        case "silent": return "Silent"
        case "regent": return "Regent"
        case "necrobinder": return "Necrobinder"
        case "defect": return "Defect"
        case "fool": return "The Fool"
        case "": return "Unknown"
        default: return key
        }
    }

    static func color(_ key: String) -> Color {
        switch key.lowercased() {
        case "ironclad": return Color(hex: 0xF2553F)
        case "silent": return Color(hex: 0x3FD97F)
        case "defect": return Color(hex: 0x4FC6FF)
        case "regent": return Color(hex: 0xFFC53A)
        case "necrobinder": return Color(hex: 0xB583FF)
        case "fool": return Color(hex: 0xF27EC0)
        default: return Theme.text2
        }
    }

    // MARK: Art (served by the site, cached on the phone)

    private static func asset(_ path: String) -> URL {
        AppConfig.assetOrigin.appendingPathComponent(path)
    }

    /// The game's own character portrait.
    static func portrait(_ key: String) -> URL? {
        roster.contains(key) ? asset("assets/sts2/characters/\(key)-v2.webp") : nil
    }

    /// The inked header figure (the same one the site's header uses).
    static func figure(_ key: String) -> URL? {
        let file: [String: String] = [
            "ironclad": "ironclad-ink-v3", "silent": "silent-ink-v3", "defect": "defect-ink-v3",
            "regent": "regent-ink-v3", "necrobinder": "necrobinder-ink-v3", "fool": "fool-ink-v3",
        ]
        return file[key].map { asset("assets/stage/\($0).webp") }
    }

    // MARK: Relics

    static func relic(_ id: String) -> String {
        let raw = id.trimmingCharacters(in: .whitespaces).lowercased()
        if let name = Labels.shared.relics[raw] ?? Labels.shared.relics[raw.replacingOccurrences(of: "_", with: "")] { return name }
        return prettify(id)
    }

    private static let relicAliases = [
        "chosen_cheese": "thechosencheese", "chosencheese": "thechosencheese", "boot": "theboot",
        "courier": "thecourier", "abacus": "theabacus", "specimen": "thespecimen",
    ]

    /// The relic's art: the 256px file, then the 128px one (the HD set lacks a few).
    static func relicArt(_ id: String) -> [URL] {
        let raw = id.trimmingCharacters(in: .whitespaces).lowercased()
        let files = Labels.shared.relicFiles
        let stripped = raw.replacingOccurrences(of: "_", with: "")
        var candidates = [raw]
        if let alias = relicAliases[raw] { candidates.append(alias) }
        candidates += [stripped, "the" + stripped]
        let parts = raw.split(separator: "_")
        if parts.count >= 3 {
            for n in 1..<parts.count { candidates.append(parts[..<n].joined(separator: "_") + "_" + parts[n...].joined()) }
        }
        guard let slug = candidates.first(where: { files.contains($0) }) else { return [] }
        return [asset("assets/sts2/relics-hd-v1/\(slug).webp"), asset("assets/sts2/relics/\(slug).webp")]
    }

    // MARK: Cards (script.js cardLabel / cardImageSrc)

    static let classTokens: Set<String> = ["ironclad", "silent", "defect", "regent", "necrobinder", "fool", "colorless", "curse", "status"]

    /// The labels.json key for a card id ("strike_silent" → "silent_strike").
    static func cardKey(_ id: String, upgraded: Bool = false) -> String? {
        let known = Labels.shared.cards
        let raw = id.trimmingCharacters(in: .whitespaces).lowercased()
        func hit(_ key: String) -> String? {
            if upgraded, known[key + "_plus"] != nil { return key + "_plus" }
            return known[key] != nil ? key : nil
        }
        if let key = hit(raw) { return key }
        let parts = raw.split(separator: "_").map(String.init)
        if parts.count >= 2, let last = parts.last, classTokens.contains(last) {
            let rest = parts.dropLast()
            if let key = hit(([last] + rest).joined(separator: "_")) ?? hit(last + "_" + rest.joined()) { return key }
        }
        if parts.count >= 3, let key = hit(parts[0] + "_" + parts[1...].joined()) { return key }
        let joined = parts.joined()
        if let key = hit(joined) { return key }
        if let key = known.keys.first(where: { $0.hasSuffix("_" + joined) }) { return key }
        return nil
    }

    /// A card's name without its upgrade ("Whirlwind").
    static func card(_ id: String) -> String {
        let base = String(id.split(separator: "+").first ?? Substring(id))
        return cardKey(base).flatMap { Labels.shared.cards[$0] } ?? prettify(base)
    }

    /// Card art, the upgraded face first, HD before the smaller set. The
    /// file names come from the site's asset list (manifest.json), which
    /// sometimes differs from the name keys ("silent_flick_flack").
    static func cardArt(_ id: String) -> [URL] {
        let raw = id.trimmingCharacters(in: .whitespaces).lowercased()
        let upgraded = raw.contains("+")
        let base = String(raw.split(separator: "+").first ?? Substring(raw))
        let files = Labels.shared.cardFiles
        var candidates: [String] = []
        func add(_ slug: String) {
            if upgraded { candidates.append(slug + "_plus") }
            candidates.append(slug)
        }
        add(base)
        let parts = base.split(separator: "_").map(String.init)
        if parts.count >= 2, let last = parts.last, classTokens.contains(last) {
            let rest = parts.dropLast()
            add(([last] + rest).joined(separator: "_"))
            add(last + "_" + rest.joined())
        }
        if parts.count >= 3 { add(parts[0] + "_" + parts[1...].joined()) }
        if let key = cardKey(base) {
            add(key)
            let k = key.split(separator: "_").map(String.init)
            if k.count >= 2 { add(k[0] + "_" + k[1...].joined(separator: "_")) }
        }
        if let key = cardKey(base), let match = files.first(where: { $0.replacingOccurrences(of: "_", with: "") == key.replacingOccurrences(of: "_", with: "") }) {
            candidates.append(match)
        }
        var seen = Set<String>()
        let slugs = candidates.filter { files.contains($0) && seen.insert($0).inserted }
        return slugs.map { asset("assets/sts2/cards-hd-v1/\($0).webp") } + slugs.map { asset("assets/sts2/cards/\($0).webp") }
    }

    /// A boss or encounter's name ("ENCOUNTER.KNIGHTS_ELITE" → "Knights Elite").
    static func boss(_ id: String) -> String {
        var raw = id.trimmingCharacters(in: .whitespaces).lowercased()
        if let dot = raw.lastIndex(of: ".") { raw = String(raw[raw.index(after: dot)...]) }
        let bosses = Labels.shared.bosses
        return bosses[raw] ?? bosses[raw.replacingOccurrences(of: "_", with: "")] ?? prettify(raw)
    }

    /// "crazy_widget" → "Crazy Widget" (script.js prettifyId).
    static func prettify(_ id: String) -> String {
        id.split(whereSeparator: { $0 == "_" || $0 == "-" })
            .map { $0.prefix(1).uppercased() + $0.dropFirst() }
            .joined(separator: " ")
    }
}

/// `labels.json`, bundled from `Web/assets/sts2/labels.json`.
final class Labels: Sendable {
    static let shared = Labels()

    let relics: [String: String]
    let cards: [String: String]
    let bosses: [String: String]
    /// Art file names (manifest.json).
    let cardFiles: Set<String>
    let relicFiles: Set<String>

    private struct File: Decodable {
        let relics: [String: String]
        let cards: [String: String]
        let bosses: [String: String]
    }

    private init() {
        let file = Bundle.main.url(forResource: "labels", withExtension: "json")
            .flatMap { try? Data(contentsOf: $0) }
            .flatMap { try? JSONDecoder().decode(File.self, from: $0) }
        relics = file?.relics ?? [:]
        cards = file?.cards ?? [:]
        bosses = file?.bosses ?? [:]
        struct Manifest: Decodable { let cards: [String]; let relics: [String] }
        let manifest = Bundle.main.url(forResource: "manifest", withExtension: "json")
            .flatMap { try? Data(contentsOf: $0) }
            .flatMap { try? JSONDecoder().decode(Manifest.self, from: $0) }
        cardFiles = Set(manifest?.cards ?? [])
        relicFiles = Set(manifest?.relics ?? [])
    }
}
