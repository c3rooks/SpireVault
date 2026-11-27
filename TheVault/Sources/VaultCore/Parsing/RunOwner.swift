import Foundation

/// Which player of a co-op save is the one whose computer holds it.
///
/// A solo save lists one player, with id 1. A co-op save lists every player
/// with their SteamID64 (17 digits), in an order that has nothing to do with
/// whose computer wrote the file, and each floor's `player_stats` rows carry
/// the same ids as `player_id`. Nothing inside the file marks the local
/// player. The desktop apps read the save folder themselves, and the folder
/// says whose saves they are: `…/SlayTheSpire2/steam/<SteamID64>/profile1/
/// saves/history/<start>.run`.
///
/// Until 2026-11-22 the readers took the first listed player, so a player who
/// joined a friend's game saw the friend's climber, deck and card picks. The
/// web reader has the same rules in `Web/lib/run-owner.js`.
public enum RunOwner {

    /// Every Steam account's SteamID64 starts with these digits.
    static let steamIDPrefix = "7656119"
    static let steamIDLength = 17
    private static let integerTypeCodes: Set<String> = ["c", "C", "s", "S", "i", "I", "l", "L", "q", "Q"]

    /// Where the local player sits in a save's player list.
    public struct Seat: Equatable {
        /// Index into `players`, in the save's order.
        public let index: Int
        /// False when no hint named anyone in a co-op save's list: the reader
        /// then shows the first player, as it always did, and leaves `seat`
        /// off the record.
        public let isKnown: Bool
    }

    /// The SteamID64 of the account folder a save sits in.
    /// - Parameter path: "…/SlayTheSpire2/steam/7656…/profile1/saves/history/1.run"
    /// - Returns: the 17 digits, or nil when no folder on the path is a Steam account
    public static func ownerID(inPath path: String) -> String? {
        let parts = path.split(whereSeparator: { $0 == "/" || $0 == "\\" })
        // The last part is the file itself; only folders name the account.
        return parts.dropLast().map(String.init).first(where: isSteamID64)
    }

    /// A player id as the save gives it: a String, or a whole JSON number.
    /// Numbers are read from their integer digits, never through a Double, so
    /// a 17- or 20-digit id keeps every digit. A number Foundation could only
    /// keep as a floating-point value is not trusted as an id.
    public static func idText(_ value: Any?) -> String? {
        switch value {
        case let text as String:
            let trimmed = text.trimmingCharacters(in: .whitespaces)
            return trimmed.isEmpty ? nil : trimmed
        case let number as NSNumber:
            guard CFGetTypeID(number) != CFBooleanGetTypeID(),
                  integerTypeCodes.contains(String(cString: number.objCType))
            else { return nil }
            return number.stringValue
        default:
            return nil
        }
    }

    /// Whether two ids name the same player: as unsigned 64-bit integers when
    /// both are numbers, else as text.
    public static func sameID(_ lhs: String?, _ rhs: String?) -> Bool {
        guard let lhs, let rhs else { return false }
        if let left = UInt64(lhs), let right = UInt64(rhs) { return left == right }
        return lhs == rhs
    }

    /// Where the local player sits in `players`.
    /// - Parameters:
    ///   - players: the save's `players`
    ///   - ownerIDs: who the local player may be, most trusted first
    /// - Returns: the first player that a hint names; for a solo save the only
    ///   player; otherwise the first player, not known
    public static func localSeat(players: [[String: Any]], ownerIDs: [String]) -> Seat {
        guard players.count > 1 else { return Seat(index: 0, isKnown: true) }
        for owner in ownerIDs {
            if let index = players.firstIndex(where: { sameID(idText($0["id"]), owner) }) {
                return Seat(index: index, isKnown: true)
            }
        }
        return Seat(index: 0, isKnown: false)
    }

    /// The local player's row of one floor's `player_stats`.
    ///
    /// A co-op floor has a row per player, each carrying that player's id as
    /// `player_id`, and the rows are not promised to follow the player list's
    /// order, so the id decides. A floor may hold fewer rows than players; a
    /// row carrying another player's id is never taken for the local one's.
    /// The seat decides only for rows that carry no id.
    /// - Parameters:
    ///   - point: one entry of `map_point_history[act]`
    ///   - player: the local player's entry in `players`
    ///   - seat: where that entry is in `players`
    ///   - isCoop: whether the save lists more than one player
    public static func statsRow(
        in point: [String: Any],
        for player: [String: Any],
        seat: Int,
        isCoop: Bool
    ) -> [String: Any]? {
        let rows = (point["player_stats"] as? [[String: Any]]) ?? []
        guard isCoop else { return rows.first }
        let playerID = idText(player["id"])
        if let mine = rows.first(where: { sameID(idText($0["player_id"]), playerID) }) {
            return mine
        }
        let bySeat = rows.indices.contains(seat) ? rows[seat] : rows.first
        let isSomeoneElses = idText(bySeat?["player_id"]) != nil && playerID != nil
        return isSomeoneElses ? nil : bySeat
    }

    static func isSteamID64(_ text: String) -> Bool {
        text.count == steamIDLength
            && text.hasPrefix(steamIDPrefix)
            && text.allSatisfy { $0.isASCII && $0.isNumber }
    }
}
