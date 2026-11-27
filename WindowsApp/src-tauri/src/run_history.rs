// run_history.rs
// ─────────────────────────────────────────────────────────────────────────────
// Reads Slay the Spire 2's finished runs (`…\profile1\saves\history\<start>.run`)
// into `RunRecord`s, which the WebView takes through
// `window.SpireVault.ingestDesktopRuns(runs)`, the call the Mac app makes.
//
// A record has the fields the Mac reader writes (VaultCore's `RunRecord`,
// `TheVault/Sources/VaultCore/Parsing/STS2RunParser.swift`), with the same
// names and meaning, plus the few the web's own reader adds that the page
// draws from (`Web/lib/sts2-run-parser.js`): game mode, abandoned, modifiers,
// the path walked act by act, and the build. `schemaVersion` is the save's
// schema, as on the web's records, not VaultCore's record version.
//
// Everything about the player (climber, deck, relics, potions, card and relic
// picks, HP, gold, badges) is the local player's: in co-op, the one whose
// Steam account folder holds the file (`run_owner`).
// ─────────────────────────────────────────────────────────────────────────────

use crate::run_owner::{self, Seat};
use crate::save_folder;
use chrono::{DateTime, SecondsFormat, Utc};
use serde::Serialize;
use serde_json::{Map, Value};
use std::path::Path;

/// Keys of the save kept verbatim under `raw`: the Mac reader's, plus
/// `is_custom_game`, which the page also reads.
const RAW_KEYS: [&str; 9] = [
    "is_custom_game",
    "was_abandoned",
    "build_id",
    "game_mode",
    "killed_by_encounter",
    "killed_by_event",
    "schema_version",
    "modifiers",
    "platform_type",
];
/// The web reader keeps at most this many daily modifiers.
const MAX_MODIFIERS: usize = 8;
/// The web reader clamps a game mode to this many characters.
const MAX_GAME_MODE_LEN: usize = 24;

/// One finished run, in the shape the page's `reviveRun` takes.
#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct RunRecord {
    pub id: String,
    /// The save's `schema_version`.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub schema_version: Option<i64>,
    /// The file's name, shown on the run's page ("From 1795067131.run").
    pub source_file: String,
    pub parsed_at: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub character: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub ascension: Option<i64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub seed: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub won: Option<bool>,
    pub floor_reached: usize,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub play_time_seconds: Option<i64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub started_at: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub ended_at: Option<String>,
    pub deck_at_end: Vec<String>,
    pub relics: Vec<String>,
    pub potions: Vec<String>,
    pub card_picks: Vec<CardPick>,
    pub relic_picks: Vec<RelicPick>,
    #[serde(rename = "maxHP", skip_serializing_if = "Option::is_none")]
    pub max_hp: Option<i64>,
    #[serde(rename = "currentHP", skip_serializing_if = "Option::is_none")]
    pub current_hp: Option<i64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub gold: Option<i64>,
    /// Co-op only: how many players the save lists.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub party_size: Option<usize>,
    /// Co-op only: everyone's climber in the save's order, null where unknown.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub party: Option<Vec<Option<String>>>,
    /// Co-op only: the local player's index in `party`. Left off when the
    /// save's folder named none of its players (the record then shows the
    /// first one).
    #[serde(skip_serializing_if = "Option::is_none")]
    pub seat: Option<usize>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub game_mode: Option<String>,
    pub was_abandoned: bool,
    /// A run from the game's Custom Run screen, which the page keeps out of
    /// win streaks. Sent only when true, as the web reader sends it.
    #[serde(skip_serializing_if = "std::ops::Not::not")]
    pub is_custom: bool,
    pub modifiers: Vec<String>,
    pub path_by_act: Vec<ActPath>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub build_id: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub raw: Option<Map<String, Value>>,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
pub struct CardPick {
    pub floor: usize,
    pub offered: Vec<String>,
    /// Left off when the player skipped.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub picked: Option<String>,
    pub source: PickSource,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
pub struct RelicPick {
    pub floor: usize,
    #[serde(rename = "relicID")]
    pub relic_id: String,
    pub source: PickSource,
}

/// Where a pick was offered; VaultCore's `PickSource` values.
#[derive(Debug, Clone, Copy, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum PickSource {
    CombatReward,
    EliteReward,
    BossReward,
    Shop,
    Event,
    Chest,
    Unknown,
}

/// One act of the path the player walked (the page's "Act Timeline").
#[derive(Debug, Clone, Serialize, PartialEq)]
pub struct ActPath {
    pub act: usize,
    pub nodes: Vec<PathNode>,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
pub struct PathNode {
    pub floor: usize,
    #[serde(rename = "type")]
    pub kind: &'static str,
}

/// What one walk over `map_point_history` finds for the local player.
#[derive(Default)]
struct FloorWalk<'a> {
    card_picks: Vec<CardPick>,
    relic_picks: Vec<RelicPick>,
    path_by_act: Vec<ActPath>,
    last_stats: Option<&'a Value>,
}

/// Parse one `.run` file. `path` is where it sits: its folders say whose
/// saves they are. Returns `None` for anything that is not a run (profile,
/// progress and settings saves have no `players` and `map_point_history`).
pub fn parse_run_json(json: &str, path: &Path) -> Option<RunRecord> {
    let save: Value = serde_json::from_str(json).ok()?;
    let players = save.get("players")?.as_array().filter(|p| !p.is_empty())?;
    let acts = save.get("map_point_history")?.as_array()?;

    let path_text = path.to_string_lossy();
    let owners: Vec<String> = run_owner::owner_id_in_path(&path_text)
        .into_iter()
        .collect();
    let is_coop = players.len() > 1;
    let seat = run_owner::local_seat(players, &owners);
    let player = &players[seat.index];

    let start = int(&save, "start_time");
    let play_time = int(&save, "run_time");
    let started_at = start.and_then(iso_from_epoch);
    let ended_at = start
        .zip(play_time)
        .and_then(|(s, t)| iso_from_epoch(s + t));
    let walk = walk_floors(acts, player, seat, is_coop);
    let stat = |key: &str| walk.last_stats.and_then(|stats| int(stats, key));
    let character = parse_character(player.get("character"));
    let (party_size, party, seat_out) = party_fields(players, seat, &character);

    Some(RunRecord {
        id: run_id(start, path),
        schema_version: int(&save, "schema_version"),
        source_file: file_name(path),
        parsed_at: now_iso(),
        character,
        ascension: int(&save, "ascension"),
        seed: text(&save, "seed"),
        won: flag(save.get("win")),
        floor_reached: acts.iter().filter_map(Value::as_array).map(Vec::len).sum(),
        play_time_seconds: play_time,
        started_at,
        ended_at,
        deck_at_end: deck(player),
        relics: id_list(player.get("relics"), "RELIC."),
        potions: id_list(player.get("potions"), "POTION."),
        max_hp: stat("max_hp"),
        current_hp: stat("current_hp"),
        gold: stat("current_gold"),
        card_picks: walk.card_picks,
        relic_picks: walk.relic_picks,
        party_size,
        party,
        seat: seat_out,
        game_mode: save
            .get("game_mode")
            .and_then(Value::as_str)
            .and_then(normalize_game_mode),
        was_abandoned: flag(save.get("was_abandoned")) == Some(true),
        is_custom: is_custom_run(&save),
        modifiers: modifiers(save.get("modifiers")),
        path_by_act: walk.path_by_act,
        build_id: text(&save, "build_id"),
        raw: raw_fields(&save, player),
    })
}

/// Every finished run under `root`, newest first. Files that are not runs,
/// or cannot be read, are skipped, as the Mac reader skips them.
pub fn scan_run_files(root: &Path) -> Vec<RunRecord> {
    let mut runs: Vec<RunRecord> = save_folder::run_files(root)
        .into_iter()
        .filter_map(|path| {
            let json = std::fs::read_to_string(&path).ok()?;
            parse_run_json(&json, &path)
        })
        .collect();
    runs.sort_by(|a, b| b.ended_at.cmp(&a.ended_at).then_with(|| b.id.cmp(&a.id)));
    runs
}

// ─── Floors ──────────────────────────────────────────────────────────────────

/// Card and relic picks, the path, and the last stats row, all the local
/// player's. Floors are counted across acts from 1, as STS2 stores no floor
/// number on a pick.
fn walk_floors<'a>(acts: &'a [Value], player: &Value, seat: Seat, is_coop: bool) -> FloorWalk<'a> {
    let mut walk = FloorWalk::default();
    let mut floor = 0;
    for (act_index, act) in acts.iter().filter_map(Value::as_array).enumerate() {
        let mut nodes = Vec::new();
        for point in act.iter().filter(|p| p.is_object()) {
            floor += 1;
            nodes.push(PathNode {
                floor,
                kind: path_kind(point),
            });
            let Some(stats) = run_owner::stats_row(point, player, seat.index, is_coop) else {
                continue;
            };
            walk.last_stats = Some(stats);
            let source = pick_source(point);
            walk.card_picks.extend(card_pick(stats, floor, source));
            walk.relic_picks.extend(relic_picks(stats, floor, source));
        }
        walk.path_by_act.push(ActPath {
            act: act_index + 1,
            nodes,
        });
    }
    walk
}

fn card_pick(stats: &Value, floor: usize, source: PickSource) -> Option<CardPick> {
    let choices = stats.get("card_choices")?.as_array()?;
    let card_id = |choice: &Value| {
        choice
            .get("card")
            .and_then(|card| card.get("id"))
            .and_then(Value::as_str)
            .map(|id| normalize("CARD.", id))
    };
    let offered: Vec<String> = choices.iter().filter_map(card_id).collect();
    let picked = choices
        .iter()
        .find(|choice| choice.get("was_picked").and_then(Value::as_bool) == Some(true))
        .and_then(card_id);
    (!offered.is_empty() || picked.is_some()).then_some(CardPick {
        floor,
        offered,
        picked,
        source,
    })
}

/// Picked relics only; a skipped relic has no place in `RelicPick`.
fn relic_picks(stats: &Value, floor: usize, source: PickSource) -> Vec<RelicPick> {
    let Some(choices) = stats.get("relic_choices").and_then(Value::as_array) else {
        return Vec::new();
    };
    choices
        .iter()
        .filter(|choice| choice.get("was_picked").and_then(Value::as_bool) == Some(true))
        .filter_map(|choice| choice.get("choice").and_then(Value::as_str))
        .map(|id| RelicPick {
            floor,
            relic_id: normalize("RELIC.", id),
            source,
        })
        .collect()
}

fn room_type(point: &Value) -> String {
    point
        .get("rooms")
        .and_then(Value::as_array)
        .and_then(|rooms| rooms.first())
        .and_then(|room| room.get("room_type"))
        .and_then(Value::as_str)
        .unwrap_or("")
        .to_lowercase()
}

fn map_point_type(point: &Value) -> String {
    text(point, "map_point_type")
        .unwrap_or_default()
        .to_lowercase()
}

/// The Mac reader's mapping of a floor to a pick source.
fn pick_source(point: &Value) -> PickSource {
    match map_point_type(point).as_str() {
        "boss" => return PickSource::BossReward,
        "elite" => return PickSource::EliteReward,
        "shop" => return PickSource::Shop,
        _ => {}
    }
    match room_type(point).as_str() {
        "monster" | "combat" => PickSource::CombatReward,
        "elite" => PickSource::EliteReward,
        "boss" => PickSource::BossReward,
        "shop" => PickSource::Shop,
        "event" => PickSource::Event,
        "ancient" | "treasure" => PickSource::Chest,
        _ => PickSource::Unknown,
    }
}

/// The web reader's room type for the path (`pickSource` there).
fn path_kind(point: &Value) -> &'static str {
    match map_point_type(point).as_str() {
        "boss" => return "boss",
        "elite" => return "elite",
        "shop" => return "shop",
        "rest" | "campfire" => return "rest",
        _ => {}
    }
    match room_type(point).as_str() {
        "monster" | "combat" => "combat",
        "elite" => "elite",
        "boss" => "boss",
        "shop" => "shop",
        "event" => "event",
        "rest" | "campfire" => "rest",
        "ancient" | "treasure" => "chest",
        _ => "unknown",
    }
}

// ─── Player ──────────────────────────────────────────────────────────────────

fn deck(player: &Value) -> Vec<String> {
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

fn id_list(items: Option<&Value>, prefix: &str) -> Vec<String> {
    objects(items)
        .filter_map(|item| item.get("id").and_then(Value::as_str))
        .map(|id| normalize(prefix, id))
        .collect()
}

/// `partySize`, `party` and `seat` for a co-op run; nothing for a solo run,
/// so a solo record is what it always was.
fn party_fields(
    players: &[Value],
    seat: Seat,
    character: &Option<String>,
) -> (Option<usize>, Option<Vec<Option<String>>>, Option<usize>) {
    if players.len() <= 1 {
        return (None, None, None);
    }
    let party = players
        .iter()
        .enumerate()
        .map(|(index, entry)| {
            let climber = if index == seat.index {
                character.clone()
            } else {
                parse_character(entry.get("character"))
            };
            climber.filter(|c| c != "unknown")
        })
        .collect();
    (
        Some(players.len()),
        Some(party),
        seat.is_known.then_some(seat.index),
    )
}

/// "CHARACTER.DEFECT" → "defect"; a climber this reader does not know is
/// "unknown", as VaultCore's `Character.from` has it.
fn parse_character(value: Option<&Value>) -> Option<String> {
    let stripped = normalize("CHARACTER.", value?.as_str()?);
    let key = stripped.replace(' ', "");
    let climber = match key.as_str() {
        "fool" | "thefool" | "the_fool" => "fool",
        "ironclad" | "ic" => "ironclad",
        "silent" | "si" => "silent",
        "regent" | "re" | "rg" => "regent",
        "necrobinder" | "nb" | "binder" => "necrobinder",
        "defect" | "df" | "de" => "defect",
        _ => "unknown",
    };
    Some(climber.to_string())
}

fn raw_fields(save: &Value, player: &Value) -> Option<Map<String, Value>> {
    let mut raw: Map<String, Value> = RAW_KEYS
        .iter()
        .filter_map(|key| save.get(*key).map(|v| ((*key).to_string(), v.clone())))
        .collect();
    if let Some(badges) = player.get("badges") {
        raw.insert("badges".to_string(), badges.clone());
    }
    (!raw.is_empty()).then_some(raw)
}

// ─── Run ─────────────────────────────────────────────────────────────────────

/// "sts2-<start_time>", the id the web and Mac readers give the same run.
fn run_id(start: Option<i64>, path: &Path) -> String {
    match start {
        Some(start) => format!("sts2-{start}"),
        None => {
            let stem = path
                .file_stem()
                .and_then(|s| s.to_str())
                .unwrap_or("unknown");
            format!("sts2-{stem}")
        }
    }
}

/// Whether a save is a Custom Run, by the web reader's rule (`isCustomRun`):
/// since v0.113 the game writes `is_custom_game` (such a run can still say
/// `game_mode: "standard"`); older builds wrote `game_mode: "custom"`.
fn is_custom_run(save: &Value) -> bool {
    let mode_is_custom = save
        .get("game_mode")
        .and_then(Value::as_str)
        .is_some_and(|mode| mode.trim().eq_ignore_ascii_case("custom"));
    flag(save.get("is_custom_game")) == Some(true) || mode_is_custom
}

/// The web reader's game mode: lower-cased, Blitz and Dread folded to their
/// names (the stats keep them off the Ascension ladder), clamped.
fn normalize_game_mode(raw: &str) -> Option<String> {
    let mode = raw.trim().to_lowercase();
    if mode.is_empty() {
        return None;
    }
    if mode.contains("blitz") {
        return Some("blitz".to_string());
    }
    if mode.contains("dread") {
        return Some("dread".to_string());
    }
    Some(mode.chars().take(MAX_GAME_MODE_LEN).collect())
}

/// Daily modifiers, as strings or `{ "id": … }`, without the prefix.
fn modifiers(value: Option<&Value>) -> Vec<String> {
    value
        .and_then(Value::as_array)
        .map(|items| {
            items
                .iter()
                .filter_map(|m| m.as_str().or_else(|| m.get("id").and_then(Value::as_str)))
                .map(|id| normalize("MODIFIER.", id))
                .filter(|id| !id.is_empty())
                .take(MAX_MODIFIERS)
                .collect()
        })
        .unwrap_or_default()
}

// ─── Small readers ───────────────────────────────────────────────────────────

/// "CARD.STRIKE_DEFECT" → "strike_defect".
pub(crate) fn normalize(prefix: &str, raw: &str) -> String {
    raw.strip_prefix(prefix).unwrap_or(raw).to_lowercase()
}

pub(crate) fn int(value: &Value, key: &str) -> Option<i64> {
    value.get(key).and_then(Value::as_i64)
}

pub(crate) fn text(value: &Value, key: &str) -> Option<String> {
    value.get(key).and_then(Value::as_str).map(str::to_string)
}

/// `true`/`false`, or the 1/0 some saves write.
fn flag(value: Option<&Value>) -> Option<bool> {
    match value? {
        Value::Bool(b) => Some(*b),
        Value::Number(n) => match n.as_i64() {
            Some(1) => Some(true),
            Some(0) => Some(false),
            _ => None,
        },
        _ => None,
    }
}

pub(crate) fn objects(value: Option<&Value>) -> impl Iterator<Item = &Value> {
    value
        .and_then(Value::as_array)
        .into_iter()
        .flatten()
        .filter(|item| item.is_object())
}

fn file_name(path: &Path) -> String {
    path.file_name()
        .map(|name| name.to_string_lossy().into_owned())
        .unwrap_or_default()
}

fn iso_from_epoch(seconds: i64) -> Option<String> {
    DateTime::<Utc>::from_timestamp(seconds, 0)
        .map(|t| t.to_rfc3339_opts(SecondsFormat::Secs, true))
}

fn now_iso() -> String {
    Utc::now().to_rfc3339_opts(SecondsFormat::Secs, true)
}

#[cfg(test)]
#[path = "run_history_tests.rs"]
mod tests;
