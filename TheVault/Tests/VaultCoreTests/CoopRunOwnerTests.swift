import XCTest
@testable import VaultCore

/// Whose side of a co-op run the Mac reader shows (`RunOwner`, `STS2RunParser`).
///
/// A co-op save lists every player and does not mark the local one. Until
/// 2026-11-22 the reader took the first player listed, so a player who joined
/// a friend's game saw the friend's climber, deck, relics and card picks.
/// The web reader has the same checks in `Web/scripts/verify-run-owner.mjs`.
final class CoopRunOwnerTests: XCTestCase {

    // Made-up SteamID64s. ME and NEIGHBOR differ only in the last digit and
    // round to the same Double, so a reader that compares ids as floating
    // point cannot tell them apart.
    private static let me = "76561198000000043"
    private static let neighbor = "76561198000000044"
    private static let ana = "76561198000004177"
    private static let bo = "76561198000090211"
    private static let nobody = "76561198000000999"

    private struct Climber {
        let character: String
        let deck: [String]
        let relic: String
        let pick: String
        let hp: Int
        let gold: Int
    }

    private static let climbers: [String: Climber] = [
        me: Climber(character: "CHARACTER.SILENT", deck: ["CARD.NEUTRALIZE", "CARD.SURVIVOR"],
                    relic: "RELIC.RING_OF_THE_SNAKE", pick: "CARD.BLADE_DANCE", hp: 41, gold: 210),
        neighbor: Climber(character: "CHARACTER.REGENT", deck: ["CARD.FALLING_STAR"],
                          relic: "RELIC.DIVINE_RIGHT", pick: "CARD.GLOW", hp: 33, gold: 12),
        ana: Climber(character: "CHARACTER.IRONCLAD", deck: ["CARD.BASH"],
                     relic: "RELIC.BURNING_BLOOD", pick: "CARD.INFLAME", hp: 70, gold: 99),
        bo: Climber(character: "CHARACTER.DEFECT", deck: ["CARD.ZAP", "CARD.DUALCAST"],
                    relic: "RELIC.CRACKED_CORE", pick: "CARD.BALL_LIGHTNING", hp: 55, gold: 150),
    ]

    private var root: URL!

    override func setUpWithError() throws {
        root = FileManager.default.temporaryDirectory
            .appendingPathComponent("coop-run-owner-\(UUID().uuidString)", isDirectory: true)
        try FileManager.default.createDirectory(at: root, withIntermediateDirectories: true)
    }

    override func tearDownWithError() throws {
        try? FileManager.default.removeItem(at: root)
    }

    // MARK: - (a) the local player's side

    func testCoopSaveListingFriendFirstShowsTheLocalPlayer() throws {
        // The friend hosted, so the save lists them first, and the floor's rows
        // are in yet another order. The second floor holds only the friend's row.
        let text = Self.saveText(order: [Self.ana, Self.me], statsOrder: [Self.me, Self.ana],
                                 secondFloorFor: [Self.ana])
        let record = try parse(text, inAccount: Self.me)

        XCTAssertEqual(record.character, .silent)
        XCTAssertEqual(record.deckAtEnd, ["neutralize", "survivor"])
        XCTAssertEqual(record.relics, ["ring_of_the_snake"])
        XCTAssertEqual(record.cardPicks.map(\.picked), ["blade_dance"],
                       "only my pick; the friend's second-floor row is never taken for mine")
        XCTAssertEqual(record.cardPicks.first?.offered, ["blade_dance", "skipped"])
        XCTAssertEqual(record.currentHP, 41)
        XCTAssertEqual(record.gold, 210)
        XCTAssertEqual(record.partySize, 2)
        XCTAssertEqual(record.party, [.ironclad, .silent])
        XCTAssertEqual(record.seat, 1)
        let badges = record.raw?["badges"]?.value as? [[String: Any]]
        XCTAssertEqual(badges?.first?["id"] as? String, "SILENT_BADGE", "my badges, not the friend's")
    }

    func testThreePlayerSaveFindsTheLocalPlayerLast() throws {
        let text = Self.saveText(order: [Self.ana, Self.bo, Self.me])
        let record = try parse(text, inAccount: Self.me)
        XCTAssertEqual(record.character, .silent)
        XCTAssertEqual(record.cardPicks.map(\.picked), ["blade_dance"])
        XCTAssertEqual(record.party, [.ironclad, .defect, .silent])
        XCTAssertEqual(record.seat, 2)
    }

    func testRecordHandedToTheWebPageCarriesTheSide() throws {
        let record = try parse(Self.saveText(order: [Self.ana, Self.me]), inAccount: Self.me)
        let json = try Self.webJSON(record)
        XCTAssertEqual(json["seat"] as? Int, 1)
        XCTAssertEqual(json["partySize"] as? Int, 2)
        XCTAssertEqual(json["party"] as? [String], ["ironclad", "silent"])
        XCTAssertEqual(json["character"] as? String, "silent")
    }

    func testCoopRecordSurvivesTheHistoryStore() throws {
        var record = try parse(Self.saveText(order: [Self.ana, Self.me]), inAccount: Self.me)
        record.party = [nil, .silent]
        let store = HistoryStore(url: root.appendingPathComponent("history.json"))
        try store.upsert([record])
        let loaded = try XCTUnwrap(store.load().runs.first)
        XCTAssertEqual(loaded.party, [nil, .silent], "an unknown climber stays unknown")
        XCTAssertEqual(loaded.seat, 1)
        XCTAssertEqual(loaded.partySize, 2)
    }

    // MARK: - (b) a folder that names nobody in the save

    func testFolderNamingNobodyGivesTheFirstPlayerAndNoSeat() throws {
        let text = Self.saveText(order: [Self.ana, Self.me])
        for record in [try parse(text, inAccount: Self.nobody), try parse(text, inAccount: nil)] {
            XCTAssertEqual(record.character, .ironclad, "the first player, as the reader always did")
            XCTAssertEqual(record.deckAtEnd, ["bash"])
            XCTAssertEqual(record.cardPicks.map(\.picked), ["inflame"])
            XCTAssertEqual(record.currentHP, 70)
            XCTAssertEqual(record.partySize, 2)
            XCTAssertEqual(record.party, [.ironclad, .silent])
            XCTAssertNil(record.seat, "no seat: the record may show a teammate's side")
            XCTAssertNil(try Self.webJSON(record)["seat"], "and the web page is not told one")
        }
    }

    func testGivenHintIsUsedWhenThePathSaysNothing() throws {
        let url = try write(Self.saveText(order: [Self.ana, Self.me]), inAccount: nil)
        let record = try XCTUnwrap(STS2RunParser(ownerIDs: [Self.me]).parse(url: url, data: Data(contentsOf: url)))
        XCTAssertEqual(record.character, .silent)
        XCTAssertEqual(record.seat, 1)
    }

    // MARK: - (c) solo saves are unchanged

    func testSoloSaveRecordIsUnchanged() throws {
        let url = Bundle.module.url(forResource: "sts2_run.run", withExtension: nil, subdirectory: "Fixtures")!
        guard case .parsed(let record) = SaveFileParser().parse(url: url) else {
            return XCTFail("the solo fixture should parse")
        }
        XCTAssertEqual(record.character, .ironclad)
        XCTAssertEqual(record.deckAtEnd, ["strike_red", "demon_form+1"])
        XCTAssertEqual(record.relics, ["burning_blood", "pendulum"])
        XCTAssertEqual(record.potions, ["fairy_in_a_bottle"])
        XCTAssertEqual(record.cardPicks.map(\.picked), ["inflame", "demon_form"])
        XCTAssertEqual(record.relicPicks.map(\.relicID), ["pendulum"])
        XCTAssertEqual(record.currentHP, 50)
        XCTAssertEqual(record.maxHP, 75)
        XCTAssertEqual(record.gold, 130)
        XCTAssertNil(record.partySize)
        XCTAssertNil(record.party)
        XCTAssertNil(record.seat)

        let keys = Set(try Self.webJSON(record).keys)
        XCTAssertEqual(keys, [
            "id", "schemaVersion", "sourceFile", "parsedAt", "character", "ascension", "seed", "won",
            "floorReached", "playTimeSeconds", "startedAt", "endedAt", "deckAtEnd", "relics",
            "potions", "cardPicks", "relicPicks", "maxHP", "currentHP", "gold", "raw",
        ], "the same keys a solo record always had")
    }

    func testSoloSaveInAnAccountFolderIsTheSameRecord() throws {
        // A solo player's id is 1, which no account folder names.
        let text = Self.saveText(order: [Self.me], solo: true)
        let fromAccount = try parse(text, inAccount: Self.me)
        let fromNowhere = try parse(text, inAccount: nil)
        XCTAssertEqual(fromAccount.character, .silent)
        XCTAssertEqual(fromAccount.cardPicks.map(\.picked), ["blade_dance"])
        XCTAssertNil(fromAccount.seat)
        XCTAssertNil(fromAccount.partySize)
        for keyPath in [\RunRecord.deckAtEnd, \RunRecord.relics] {
            XCTAssertEqual(fromAccount[keyPath: keyPath], fromNowhere[keyPath: keyPath])
        }
        XCTAssertEqual(fromAccount.cardPicks, fromNowhere.cardPicks)
        XCTAssertEqual(fromAccount.currentHP, fromNowhere.currentHP)
    }

    // MARK: - (d) 64-bit ids keep every digit

    func testSeventeenDigitIDsAreComparedExactly() throws {
        XCTAssertEqual(Double(Self.me)!, Double(Self.neighbor)!, "as Doubles the two ids are one number")

        let text = Self.saveText(order: [Self.neighbor, Self.me])
        let mine = try parse(text, inAccount: Self.me)
        XCTAssertEqual(mine.character, .silent)
        XCTAssertEqual(mine.cardPicks.map(\.picked), ["blade_dance"])
        XCTAssertEqual(mine.seat, 1)

        let theirs = try parse(text, inAccount: Self.neighbor)
        XCTAssertEqual(theirs.character, .regent)
        XCTAssertEqual(theirs.cardPicks.map(\.picked), ["glow"])
        XCTAssertEqual(theirs.seat, 0)
    }

    func testPlayerIDsReadFromJSONKeepEveryDigit() throws {
        let text = #"{"a": 76561198000000043, "b": 18446744073709551615, "c": 1, "d": "76561198000000043", "e": 7.6e16, "f": true}"#
        let object = try XCTUnwrap(JSONSerialization.jsonObject(with: Data(text.utf8)) as? [String: Any])
        XCTAssertEqual(RunOwner.idText(object["a"]), "76561198000000043")
        XCTAssertEqual(RunOwner.idText(object["b"]), "18446744073709551615", "the largest unsigned 64-bit id")
        XCTAssertEqual(RunOwner.idText(object["c"]), "1")
        XCTAssertEqual(RunOwner.idText(object["d"]), "76561198000000043")
        XCTAssertNil(RunOwner.idText(object["e"]), "a floating-point number is not trusted as an id")
        XCTAssertNil(RunOwner.idText(object["f"]))
        XCTAssertTrue(RunOwner.sameID("18446744073709551615", "18446744073709551615"))
        XCTAssertFalse(RunOwner.sameID(Self.me, Self.neighbor))
        XCTAssertFalse(RunOwner.sameID(nil, Self.me))
    }

    // MARK: - the account folder in a path

    func testSteamIDOfTheAccountFolderInAPath() {
        XCTAssertEqual(RunOwner.ownerID(inPath: "/x/SlayTheSpire2/steam/\(Self.me)/profile1/saves/history/1.run"), Self.me)
        XCTAssertEqual(RunOwner.ownerID(inPath: "steam/\(Self.me)/modded/profile2/saves/history/1.run"), Self.me)
        XCTAssertEqual(RunOwner.ownerID(inPath: #"C:\x\AppData\Roaming\SlayTheSpire2\steam\\#(Self.ana)\profile1\saves\history\1.run"#), Self.ana)
        XCTAssertNil(RunOwner.ownerID(inPath: "/x/history/1790000000.run"), "the history folder by itself says nothing")
        XCTAssertNil(RunOwner.ownerID(inPath: "steam/7656119800000004/profile1/1.run"), "16 digits is not a Steam ID")
        XCTAssertNil(RunOwner.ownerID(inPath: "steam/12345678901234567/profile1/1.run"), "17 digits that are not a Steam account")
        XCTAssertNil(RunOwner.ownerID(inPath: "history/\(Self.me).run"), "a file's name is not a folder")
    }

    // MARK: - Helpers

    /// A save written the way the game writes it: ids as bare JSON numbers.
    private static func saveText(
        order: [String],
        statsOrder: [String]? = nil,
        secondFloorFor: [String] = [],
        solo: Bool = false
    ) -> String {
        let id = { (steamID: String) in solo ? "1" : steamID }
        let players = order.map { steamID -> String in
            let c = climbers[steamID]!
            let deck = c.deck.map { #"{"id":"\#($0)","current_upgrade_level":0}"# }.joined(separator: ",")
            let badge = c.character.replacingOccurrences(of: "CHARACTER.", with: "") + "_BADGE"
            return #"{"badges":[{"id":"\#(badge)"}],"character":"\#(c.character)","deck":[\#(deck)],"id":\#(id(steamID)),"potions":[],"relics":[{"id":"\#(c.relic)"}]}"#
        }
        let row = { (steamID: String, pick: String, hp: Int) -> String in
            let c = climbers[steamID]!
            return #"{"card_choices":[{"card":{"id":"\#(pick)"},"was_picked":true},{"card":{"id":"CARD.SKIPPED"},"was_picked":false}],"current_gold":\#(c.gold),"current_hp":\#(hp),"max_hp":80,"player_id":\#(id(steamID))}"#
        }
        let firstRows = (statsOrder ?? order).map { row($0, climbers[$0]!.pick, climbers[$0]!.hp) }
        var points = [#"{"map_point_type":"monster","player_stats":[\#(firstRows.joined(separator: ","))],"rooms":[{"room_type":"monster"}]}"#]
        if !secondFloorFor.isEmpty {
            let rows = secondFloorFor.map { row($0, "CARD.SOMEONE_ELSES", 1) }
            points.append(#"{"map_point_type":"elite","player_stats":[\#(rows.joined(separator: ","))],"rooms":[{"room_type":"elite"}]}"#)
        }
        return #"{"acts":["ACT.OVERGROWTH"],"ascension":5,"build_id":"v0.113.0","game_mode":"standard","killed_by_encounter":"NONE.NONE","map_point_history":[[\#(points.joined(separator: ","))]],"platform_type":"steam","players":[\#(players.joined(separator: ","))],"run_time":900,"schema_version":11,"seed":"COOPSEED","start_time":1790000000,"was_abandoned":false,"win":true}"#
    }

    /// Writes the save where the game would: in the account's history folder,
    /// or in a bare `history` folder when `account` is nil.
    private func write(_ text: String, inAccount account: String?) throws -> URL {
        let folder = account.map {
            root.appendingPathComponent("SlayTheSpire2/steam/\($0)/profile1/saves/history", isDirectory: true)
        } ?? root.appendingPathComponent("history", isDirectory: true)
        try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        let url = folder.appendingPathComponent("1790000000.run")
        try Data(text.utf8).write(to: url)
        return url
    }

    private struct SaveDidNotParse: Error {}

    private func parse(_ text: String, inAccount account: String?) throws -> RunRecord {
        let url = try write(text, inAccount: account)
        guard case .parsed(let record) = SaveFileParser().parse(url: url) else {
            throw SaveDidNotParse()
        }
        return record
    }

    /// The record as the Mac app hands it to `window.SpireVault.ingestDesktopRuns`.
    private static func webJSON(_ record: RunRecord) throws -> [String: Any] {
        let encoder = JSONEncoder()
        encoder.dateEncodingStrategy = .iso8601
        let data = try encoder.encode(record)
        return try XCTUnwrap(JSONSerialization.jsonObject(with: data) as? [String: Any])
    }
}
