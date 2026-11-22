// save_reader.rs
// ─────────────────────────────────────────────────────────────────────────────
// Reads STS2's live save (`…\profile1\saves\current_run.save`) into a
// `LiveRunSnapshot`, the shape the Mac app's `STS2LiveSaveReader` produces.
//
// The live save has the layout of a finished run: a `players` list and a
// `map_point_history`, with the live HP and gold on the player. In co-op the
// snapshot is the local player's (`run_owner`), never whoever is listed first.
// ─────────────────────────────────────────────────────────────────────────────

use crate::run_history::{int, normalize, objects, text};
use crate::run_owner;
use crate::save_folder;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::path::Path;

/// Live in-game snapshot. Matches the shape `OverlayAIService` consumes on
/// macOS.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Default)]
#[serde(rename_all = "camelCase")]
pub struct LiveRunSnapshot {
    pub in_progress: bool,
    pub character: Option<String>,
    pub ascension: Option<i32>,
    pub floor: i32,
    pub act: Option<i32>,
    pub current_hp: Option<i32>,
    pub max_hp: Option<i32>,
    pub gold: Option<i32>,
    pub seed: Option<String>,
    pub game_mode: Option<String>,
    pub modifiers: Vec<String>,
    pub deck: Vec<String>,
    pub relics: Vec<String>,
    pub potions: Vec<String>,
    pub last_room_type: Option<String>,
    pub file_modified_at: Option<String>,
    pub source_path: Option<String>,
}

// Empty potion slots — same filter as `STS2LiveSaveReader` on macOS. A slot
// shifting position would otherwise read as a potion used and found.
const EMPTY_POTION_IDS: &[&str] = &["empty_potion", "placeholder", "empty", "none", ""];

/// Read the live save under the save folder `root`. `None` when no run is
/// being played (no live save) or the file cannot be read.
pub fn read_live_snapshot(root: &Path) -> Option<LiveRunSnapshot> {
    let path = save_folder::live_save(root)?;
    let contents = std::fs::read_to_string(&path).ok()?;
    let modified = std::fs::metadata(&path)
        .and_then(|m| m.modified())
        .ok()
        .map(|t| chrono::DateTime::<chrono::Utc>::from(t).to_rfc3339());
    parse_save_json(
        &contents,
        modified,
        Some(path.to_string_lossy().into_owned()),
    )
}

/// Parse a live save's JSON. `source_path` is where it sits: its folders say
/// whose save it is, and its name says whether the run is still going.
pub fn parse_save_json(
    json: &str,
    modified_at: Option<String>,
    source_path: Option<String>,
) -> Option<LiveRunSnapshot> {
    let save: Value = serde_json::from_str(json).ok()?;
    let players = save.get("players")?.as_array().filter(|p| !p.is_empty())?;
    let acts = save.get("map_point_history")?.as_array()?;
    let path = source_path.clone().unwrap_or_default();

    let owners: Vec<String> = run_owner::owner_id_in_path(&path).into_iter().collect();
    let is_coop = players.len() > 1;
    let seat = run_owner::local_seat(players, &owners);
    let player = &players[seat.index];

    let mut floor = 0;
    let mut last_room_type = None;
    let mut last_stats = None;
    let act_count = acts.iter().filter_map(Value::as_array).count();
    for point in acts
        .iter()
        .filter_map(Value::as_array)
        .flatten()
        .filter(|p| p.is_object())
    {
        floor += 1;
        last_room_type = Some(live_room_type(point));
        if let Some(stats) = run_owner::stats_row(point, player, seat.index, is_coop) {
            last_stats = Some(stats);
        }
    }
    let live = |player_keys: &[&str], stats_key: &str| -> Option<i32> {
        player_keys
            .iter()
            .find_map(|key| int(player, key))
            .or_else(|| last_stats.and_then(|stats| int(stats, stats_key)))
            .and_then(|v| i32::try_from(v).ok())
    };

    Some(LiveRunSnapshot {
        in_progress: is_in_progress(&save, &path),
        character: live_character(&save, player),
        ascension: int(&save, "ascension").and_then(|v| i32::try_from(v).ok()),
        floor,
        act: (act_count > 0).then(|| i32::try_from(act_count).unwrap_or(i32::MAX)),
        current_hp: live(&["current_hp"], "current_hp"),
        max_hp: live(&["max_hp"], "max_hp"),
        gold: live(&["gold", "current_gold"], "current_gold"),
        seed: text(&save, "seed"),
        game_mode: text(&save, "game_mode")
            .filter(|m| !m.is_empty())
            .map(|m| m.to_lowercase()),
        modifiers: live_modifiers(save.get("modifiers")),
        deck: live_deck(player),
        relics: ids(player.get("relics"), "RELIC."),
        potions: ids(player.get("potions"), "POTION.")
            .into_iter()
            .filter(|id| !EMPTY_POTION_IDS.contains(&id.as_str()))
            .collect(),
        last_room_type: last_room_type.filter(|kind| kind != "unknown"),
        file_modified_at: modified_at,
        source_path,
    })
}

/// The Mac reader's rules: a file named current_run is live; otherwise a run
/// with a result, an abandon or a killer is over.
fn is_in_progress(save: &Value, path: &str) -> bool {
    let name = Path::new(path)
        .file_name()
        .map(|n| n.to_string_lossy().to_lowercase())
        .unwrap_or_default();
    if name.contains("current_run") {
        return true;
    }
    let has_result = match save.get("win") {
        Some(Value::Bool(_)) => true,
        Some(Value::Number(n)) => matches!(n.as_i64(), Some(0 | 1)),
        _ => false,
    };
    let abandoned = save.get("was_abandoned").and_then(Value::as_bool) == Some(true);
    let killed = text(save, "killed_by_encounter").is_some_and(|k| !k.is_empty());
    !(has_result || abandoned || killed)
}

fn live_character(save: &Value, player: &Value) -> Option<String> {
    player
        .get("character_id")
        .and_then(Value::as_str)
        .or_else(|| player.get("character").and_then(Value::as_str))
        .or_else(|| save.get("character").and_then(Value::as_str))
        .or_else(|| {
            player
                .get("character")
                .and_then(|c| c.get("id"))
                .and_then(Value::as_str)
        })
        .map(|raw| normalize("CHARACTER.", raw))
}

fn live_deck(player: &Value) -> Vec<String> {
    objects(player.get("deck"))
        .filter_map(|card| {
            let base = normalize("CARD.", card.get("id")?.as_str()?);
            let upgrade = int(card, "current_upgrade_level").unwrap_or(0);
            Some(if upgrade > 0 {
                format!("{base}+{upgrade}")
            } else {
                base
            })
        })
        .collect()
}

fn ids(items: Option<&Value>, prefix: &str) -> Vec<String> {
    objects(items)
        .filter_map(|item| item.get("id").and_then(Value::as_str))
        .map(|id| normalize(prefix, id))
        .collect()
}

fn live_modifiers(value: Option<&Value>) -> Vec<String> {
    value
        .and_then(Value::as_array)
        .into_iter()
        .flatten()
        .filter_map(|m| m.as_str().or_else(|| m.get("id").and_then(Value::as_str)))
        .map(|id| normalize("MODIFIER.", id))
        .collect()
}

fn live_room_type(point: &Value) -> String {
    let map_point = text(point, "map_point_type")
        .unwrap_or_default()
        .to_lowercase();
    match map_point.as_str() {
        "boss" | "elite" | "shop" => return map_point,
        _ => {}
    }
    let room = point
        .get("rooms")
        .and_then(Value::as_array)
        .and_then(|rooms| rooms.first())
        .and_then(|room| text(room, "room_type"))
        .unwrap_or_default()
        .to_lowercase();
    let kind = match room.as_str() {
        "monster" | "combat" => "combat",
        "elite" => "elite",
        "boss" => "boss",
        "shop" => "shop",
        "event" => "event",
        "rest" | "campfire" => "rest",
        "ancient" | "treasure" => "chest",
        _ => "unknown",
    };
    kind.to_string()
}

#[cfg(test)]
mod tests {
    use super::*;

    const ME: &str = "76561198000000043";
    const FRIEND: &str = "76561198000004177";

    fn live_save_text() -> String {
        format!(
            r#"{{
              "ascension": 3, "seed": "ABC", "game_mode": "standard",
              "players": [
                {{"id": {FRIEND}, "character": "CHARACTER.IRONCLAD", "current_hp": 70, "max_hp": 80, "gold": 99,
                  "deck": [{{"id": "CARD.BASH"}}], "relics": [{{"id": "RELIC.BURNING_BLOOD"}}], "potions": []}},
                {{"id": {ME}, "character": "CHARACTER.SILENT", "current_hp": 41, "max_hp": 70, "gold": 210,
                  "deck": [{{"id": "CARD.NEUTRALIZE", "current_upgrade_level": 1}}],
                  "relics": [{{"id": "RELIC.RING_OF_THE_SNAKE"}}],
                  "potions": [{{"id": "POTION.FIRE_POTION"}}, {{"id": "POTION.empty_potion"}}]}}
              ],
              "map_point_history": [[
                {{"map_point_type": "monster", "rooms": [{{"room_type": "monster"}}],
                  "player_stats": [{{"player_id": {FRIEND}, "current_hp": 70}}, {{"player_id": {ME}, "current_hp": 41}}]}},
                {{"map_point_type": "rest", "rooms": [{{"room_type": "rest"}}], "player_stats": []}}
              ]]
            }}"#
        )
    }

    #[test]
    fn a_coop_live_save_is_the_local_players() {
        let path = format!("/saves/SlayTheSpire2/steam/{ME}/profile1/saves/current_run.save");
        let snap = parse_save_json(&live_save_text(), None, Some(path)).unwrap();
        assert!(snap.in_progress);
        assert_eq!(snap.character.as_deref(), Some("silent"));
        assert_eq!(
            (snap.current_hp, snap.max_hp, snap.gold),
            (Some(41), Some(70), Some(210))
        );
        assert_eq!(snap.deck, vec!["neutralize+1"]);
        assert_eq!(snap.relics, vec!["ring_of_the_snake"]);
        assert_eq!(
            snap.potions,
            vec!["fire_potion"],
            "empty slots are not potions"
        );
        assert_eq!((snap.floor, snap.act), (2, Some(1)));
        assert_eq!(snap.last_room_type.as_deref(), Some("rest"));
    }

    #[test]
    fn a_finished_run_read_as_a_snapshot_is_not_in_progress() {
        let finished =
            live_save_text().replacen("\"ascension\": 3", "\"ascension\": 3, \"win\": false", 1);
        let path = format!("/saves/SlayTheSpire2/steam/{ME}/profile1/saves/history/1.run");
        let snap = parse_save_json(&finished, None, Some(path)).unwrap();
        assert!(!snap.in_progress);
    }

    #[test]
    fn a_profile_save_is_not_a_snapshot() {
        assert!(parse_save_json(r#"{"progress": 1}"#, None, None).is_none());
    }
}
