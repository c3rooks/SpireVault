// Tests for run_history.rs: whose side of a run the Windows reader shows,
// and the record shape the page takes. The Mac reader has the same checks in
// `TheVault/Tests/VaultCoreTests/CoopRunOwnerTests.swift`, the web reader in
// `Web/scripts/verify-run-owner.mjs`.

use super::*;
use serde_json::json;
use std::path::PathBuf;

// Made-up SteamID64s. ME and NEIGHBOR differ only in the last digit and
// round to the same f64, so a reader that compares ids as floats cannot tell
// them apart.
const ME: &str = "76561198000000043";
const NEIGHBOR: &str = "76561198000000044";
const ANA: &str = "76561198000004177";
const NOBODY: &str = "76561198000000999";
const START: i64 = 1_795_000_000;

struct Climber {
    character: &'static str,
    deck: &'static [&'static str],
    relic: &'static str,
    pick: &'static str,
    hp: i64,
    gold: i64,
}

fn climber(id: &str) -> Climber {
    match id {
        ME => Climber {
            character: "CHARACTER.SILENT",
            deck: &["CARD.NEUTRALIZE", "CARD.SURVIVOR"],
            relic: "RELIC.RING_OF_THE_SNAKE",
            pick: "CARD.BLADE_DANCE",
            hp: 41,
            gold: 210,
        },
        NEIGHBOR => Climber {
            character: "CHARACTER.REGENT",
            deck: &["CARD.FALLING_STAR"],
            relic: "RELIC.DIVINE_RIGHT",
            pick: "CARD.GLOW",
            hp: 33,
            gold: 12,
        },
        _ => Climber {
            character: "CHARACTER.IRONCLAD",
            deck: &["CARD.BASH"],
            relic: "RELIC.BURNING_BLOOD",
            pick: "CARD.INFLAME",
            hp: 70,
            gold: 99,
        },
    }
}

/// A player entry with its id written as a bare JSON number, as the game
/// writes it.
fn player_json(id: &str) -> String {
    let c = climber(id);
    let deck: Vec<String> = c
        .deck
        .iter()
        .map(|card| format!(r#"{{"id":"{card}"}}"#))
        .collect();
    format!(
        r#"{{"id":{id},"character":"{}","deck":[{}],"relics":[{{"id":"{}"}}],"potions":[],"badges":[{{"id":"{}_BADGE"}}]}}"#,
        c.character,
        deck.join(","),
        c.relic,
        c.character.trim_start_matches("CHARACTER."),
    )
}

fn stats_json(id: &str, floor: u32) -> String {
    let c = climber(id);
    format!(
        r#"{{"player_id":{id},"current_hp":{},"max_hp":80,"current_gold":{},
            "card_choices":[{{"card":{{"id":"{}"}},"was_picked":true}},{{"card":{{"id":"CARD.SKIPPED"}},"was_picked":false}}],
            "relic_choices":[{{"choice":"{}","was_picked":{}}}]}}"#,
        c.hp - i64::from(floor),
        c.gold,
        c.pick,
        c.relic,
        floor == 1,
    )
}

/// A co-op save listing `order`; floor one has a row for each of
/// `stats_order`, floor two only for `second_floor_for`.
fn coop_save(order: &[&str], stats_order: &[&str], second_floor_for: &[&str]) -> String {
    let players: Vec<String> = order.iter().map(|id| player_json(id)).collect();
    let first: Vec<String> = stats_order.iter().map(|id| stats_json(id, 1)).collect();
    let second: Vec<String> = second_floor_for
        .iter()
        .map(|id| stats_json(id, 2))
        .collect();
    format!(
        r#"{{"start_time":{START},"run_time":1875,"win":false,"ascension":4,"seed":"COOPSEED",
            "schema_version":11,"build_id":"v0.113.1","game_mode":"standard","was_abandoned":false,
            "killed_by_encounter":"ENCOUNTER.KNIGHTS_ELITE","platform_type":"steam","modifiers":[],
            "players":[{}],
            "map_point_history":[[
              {{"map_point_type":"monster","rooms":[{{"room_type":"monster"}}],"player_stats":[{}]}},
              {{"map_point_type":"elite","rooms":[{{"room_type":"elite"}}],"player_stats":[{}]}}
            ]]}}"#,
        players.join(","),
        first.join(","),
        second.join(","),
    )
}

fn history_path(account: Option<&str>) -> PathBuf {
    let account = account.map(|id| format!("steam/{id}/")).unwrap_or_default();
    PathBuf::from(format!(
        "/saves/SlayTheSpire2/{account}profile1/saves/history/{START}.run"
    ))
}

fn parse(text: &str, account: Option<&str>) -> RunRecord {
    parse_run_json(text, &history_path(account)).expect("the save parses as a run")
}

/// The record as the page receives it through `ingestDesktopRuns`.
fn web_json(record: &RunRecord) -> Value {
    serde_json::to_value(record).unwrap()
}

#[test]
fn a_solo_save_reads_its_only_player() {
    let text = format!(
        r#"{{"start_time":{START},"run_time":1875,"win":true,"ascension":6,"seed":"XRFSQVQP53",
            "schema_version":11,"build_id":"v0.113.1","game_mode":"standard","was_abandoned":false,
            "killed_by_encounter":"NONE.NONE","modifiers":[],
            "players":[{{"id":1,"character":"CHARACTER.DEFECT",
              "deck":[{{"id":"CARD.STRIKE_DEFECT"}},{{"id":"CARD.ZAP","current_upgrade_level":1}}],
              "relics":[{{"id":"RELIC.CRACKED_CORE"}}],"potions":[{{"id":"POTION.FIRE_POTION","slot_index":0}}],
              "badges":[{{"id":"ELITE","rarity":"bronze"}}]}}],
            "map_point_history":[[
              {{"map_point_type":"monster","rooms":[{{"room_type":"monster"}}],"player_stats":[{{"player_id":1,
                "current_hp":54,"max_hp":75,"current_gold":114,
                "card_choices":[{{"card":{{"id":"CARD.COOLHEADED"}},"was_picked":true}},{{"card":{{"id":"CARD.BEAM_CELL"}},"was_picked":false}}],
                "relic_choices":[]}}]}}
            ],[
              {{"map_point_type":"rest","rooms":[{{"room_type":"rest"}}],"player_stats":[{{"player_id":1,
                "current_hp":60,"max_hp":75,"current_gold":120,"card_choices":[{{"card":{{"id":"CARD.ZAP"}},"was_picked":false}}]}}]}}
            ]]}}"#
    );
    let record = parse(&text, Some(ME));

    assert_eq!(record.id, format!("sts2-{START}"));
    assert_eq!(record.source_file, format!("{START}.run"));
    assert_eq!(record.character.as_deref(), Some("defect"));
    assert_eq!(record.won, Some(true));
    assert_eq!(record.ascension, Some(6));
    assert_eq!(record.floor_reached, 2);
    assert_eq!(record.deck_at_end, vec!["strike_defect", "zap+1"]);
    assert_eq!(record.relics, vec!["cracked_core"]);
    assert_eq!(record.potions, vec!["fire_potion"]);
    assert_eq!(
        (record.current_hp, record.max_hp, record.gold),
        (Some(60), Some(75), Some(120))
    );
    assert_eq!(record.card_picks.len(), 2);
    assert_eq!(record.card_picks[0].picked.as_deref(), Some("coolheaded"));
    assert_eq!(
        record.card_picks[0].offered,
        vec!["coolheaded", "beam_cell"]
    );
    assert_eq!(record.card_picks[0].source, PickSource::CombatReward);
    assert_eq!(
        record.card_picks[1].picked, None,
        "a skipped reward has no pick"
    );
    assert_eq!(
        (record.party_size, record.seat),
        (None, None),
        "a solo record has no party"
    );
    assert!(record.party.is_none());
}

#[test]
fn a_solo_record_has_the_shape_the_page_reads() {
    let text = coop_save(&[ANA], &[ANA], &[]);
    let json = web_json(&parse(&text, Some(ME)));

    assert_eq!(json["startedAt"], "2026-11-18T11:06:40Z");
    assert_eq!(json["endedAt"], "2026-11-18T11:37:55Z");
    assert_eq!(json["playTimeSeconds"], 1875);
    assert_eq!(json["deckAtEnd"], json!(["bash"]));
    assert_eq!(json["currentHP"], 69);
    assert_eq!(json["maxHP"], 80);
    assert_eq!(json["gold"], 99);
    assert_eq!(
        json["relicPicks"],
        json!([{"floor": 1, "relicID": "burning_blood", "source": "combatReward"}])
    );
    assert_eq!(
        json["cardPicks"][0]["offered"],
        json!(["inflame", "skipped"])
    );
    assert_eq!(json["gameMode"], "standard");
    assert_eq!(json["wasAbandoned"], false);
    assert_eq!(json["schemaVersion"], 11);
    assert_eq!(
        json["raw"]["killed_by_encounter"],
        "ENCOUNTER.KNIGHTS_ELITE"
    );
    assert_eq!(
        json["pathByAct"],
        json!([{"act": 1, "nodes": [{"floor": 1, "type": "combat"}, {"floor": 2, "type": "elite"}]}])
    );
    for key in ["partySize", "party", "seat"] {
        assert!(json.get(key).is_none(), "a solo record leaves out {key}");
    }
}

#[test]
fn a_coop_save_listing_a_friend_first_shows_the_local_player() {
    // The friend hosted, so the save lists them first, and the floor's rows
    // are in yet another order. The second floor holds only the friend's row.
    let text = coop_save(&[ANA, ME], &[ME, ANA], &[ANA]);
    let record = parse(&text, Some(ME));

    assert_eq!(record.character.as_deref(), Some("silent"));
    assert_eq!(record.deck_at_end, vec!["neutralize", "survivor"]);
    assert_eq!(record.relics, vec!["ring_of_the_snake"]);
    let picks: Vec<_> = record
        .card_picks
        .iter()
        .map(|p| p.picked.as_deref())
        .collect();
    assert_eq!(
        picks,
        vec![Some("blade_dance")],
        "the friend's second-floor row is never taken for mine"
    );
    assert_eq!(record.card_picks[0].offered, vec!["blade_dance", "skipped"]);
    assert_eq!(record.relic_picks.len(), 1);
    assert_eq!(record.relic_picks[0].relic_id, "ring_of_the_snake");
    assert_eq!((record.current_hp, record.gold), (Some(40), Some(210)));
    assert_eq!(record.party_size, Some(2));
    assert_eq!(
        record.party,
        Some(vec![
            Some("ironclad".to_string()),
            Some("silent".to_string())
        ])
    );
    assert_eq!(record.seat, Some(1));
    let json = web_json(&record);
    assert_eq!(
        json["raw"]["badges"],
        json!([{"id": "SILENT_BADGE"}]),
        "my badges, not the friend's"
    );
    assert_eq!(json["partySize"], 2);
    assert_eq!(json["seat"], 1);
}

#[test]
fn a_folder_that_names_nobody_in_the_save_shows_the_first_player_without_a_seat() {
    let text = coop_save(&[ANA, ME], &[ANA, ME], &[]);
    for account in [None, Some(NOBODY)] {
        let record = parse(&text, account);
        assert_eq!(
            record.character.as_deref(),
            Some("ironclad"),
            "first listed, as before"
        );
        assert_eq!(record.party_size, Some(2));
        assert_eq!(record.seat, None, "unknown side: no seat");
        assert!(web_json(&record).get("seat").is_none());
    }
}

#[test]
fn a_17_digit_id_is_compared_exactly() {
    // NEIGHBOR is listed first and rounds to the same f64 as ME; only an exact
    // comparison finds ME in the second seat.
    let text = coop_save(&[NEIGHBOR, ME], &[NEIGHBOR, ME], &[]);
    let record = parse(&text, Some(ME));
    assert_eq!(record.seat, Some(1));
    assert_eq!(record.character.as_deref(), Some("silent"));
    assert_eq!(record.card_picks[0].picked.as_deref(), Some("blade_dance"));
    assert_eq!(record.current_hp, Some(40));

    let neighbor = parse(&text, Some(NEIGHBOR));
    assert_eq!(neighbor.seat, Some(0));
    assert_eq!(neighbor.character.as_deref(), Some("regent"));
}

#[test]
fn ids_written_as_strings_match_the_folder_too() {
    let text = coop_save(&[ANA, ME], &[ME, ANA], &[])
        .replace(&format!("\"id\":{ME}"), &format!("\"id\":\"{ME}\""));
    assert_eq!(parse(&text, Some(ME)).seat, Some(1));
}

#[test]
fn a_custom_run_is_marked_for_the_page_and_a_standard_one_is_not() {
    let standard = coop_save(&[ANA], &[ANA], &[]);
    let json = web_json(&parse(&standard, Some(ME)));
    assert!(
        json.get("isCustom").is_none(),
        "an ordinary run carries no isCustom"
    );

    // v0.113+: the flag, with the mode still "standard".
    let flagged = standard.replace(
        "\"game_mode\":\"standard\"",
        "\"game_mode\":\"standard\",\"is_custom_game\":true",
    );
    let json = web_json(&parse(&flagged, Some(ME)));
    assert_eq!(json["isCustom"], true);
    assert_eq!(json["raw"]["is_custom_game"], true);

    // Older builds: no flag, the mode says it.
    let older = standard.replace("\"game_mode\":\"standard\"", "\"game_mode\":\"Custom\"");
    assert!(parse(&older, Some(ME)).is_custom);
}

#[test]
fn a_profile_or_settings_save_is_not_a_run() {
    assert!(parse_run_json(
        r#"{"schema_version": 1, "unlocks": []}"#,
        &history_path(Some(ME))
    )
    .is_none());
    assert!(parse_run_json(
        r#"{"players": [], "map_point_history": []}"#,
        &history_path(Some(ME))
    )
    .is_none());
    assert!(parse_run_json("not json", &history_path(Some(ME))).is_none());
}

#[test]
fn blitz_and_dread_modes_fold_to_their_names() {
    assert_eq!(normalize_game_mode("BLITZ_MODE").as_deref(), Some("blitz"));
    assert_eq!(normalize_game_mode("Dread").as_deref(), Some("dread"));
    assert_eq!(normalize_game_mode("  "), None);
}

/// Reads every run in the folder `VAULT_SAVE_DIR` names (the real game folder
/// or a demo one): `cargo test -- --ignored --nocapture`.
#[test]
#[ignore]
fn reads_every_run_in_vault_save_dir() {
    let root = std::env::var_os("VAULT_SAVE_DIR")
        .map(PathBuf::from)
        .expect("set VAULT_SAVE_DIR");
    let files = crate::save_folder::run_files(&root);
    let started = std::time::Instant::now();
    let runs = scan_run_files(&root);
    let elapsed = started.elapsed();
    let missing_climber = runs.iter().filter(|r| r.character.is_none()).count();
    let empty_deck = runs.iter().filter(|r| r.deck_at_end.is_empty()).count();
    let coop = runs.iter().filter(|r| r.party_size.is_some()).count();
    let seated = runs.iter().filter(|r| r.seat.is_some()).count();
    let picks: usize = runs.iter().map(|r| r.card_picks.len()).sum();
    println!(
        "{} files, {} runs in {elapsed:?}; co-op {coop} (seated {seated}); no climber {missing_climber}; empty deck {empty_deck}; {picks} card picks",
        files.len(),
        runs.len()
    );
    assert_eq!(runs.len(), files.len(), "every .run file reads as a run");
    assert_eq!(missing_climber, 0);
    // VAULT_DUMP=<file> writes the records as the page would get them, to
    // compare with the Mac and web readers.
    if let Some(out) = std::env::var_os("VAULT_DUMP") {
        std::fs::write(out, serde_json::to_string(&runs).unwrap()).unwrap();
    }
}
