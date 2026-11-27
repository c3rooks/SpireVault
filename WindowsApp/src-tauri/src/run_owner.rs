// run_owner.rs
// ─────────────────────────────────────────────────────────────────────────────
// Which player of a co-op save is the one whose computer holds it.
//
// A solo save lists one player, with id 1. A co-op save lists every player
// with their SteamID64 (17 digits), in an order that has nothing to do with
// whose computer wrote the file, and each floor's `player_stats` rows carry
// the same ids as `player_id`. Nothing inside the file marks the local
// player. The desktop app reads the save folder itself, and the folder says
// whose saves they are:
//   %APPDATA%\SlayTheSpire2\steam\<SteamID64>\profile1\saves\history\<start>.run
//
// Until 2026-11-22 the readers took the first listed player, so a player who
// joined a friend's game saw the friend's climber, deck and card picks. The
// same rules live in `Web/lib/run-owner.js` and in the Mac app's
// `VaultCore/Parsing/RunOwner.swift`.
// ─────────────────────────────────────────────────────────────────────────────

use serde_json::Value;

/// Every Steam account's SteamID64 starts with these digits.
const STEAM_ID_PREFIX: &str = "7656119";
const STEAM_ID_LEN: usize = 17;

/// Where the local player sits in a save's `players` list.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Seat {
    /// Index into `players`, in the save's order.
    pub index: usize,
    /// False when no hint named anyone in a co-op save's list: the reader
    /// then shows the first player and leaves `seat` off the record.
    pub is_known: bool,
}

/// The SteamID64 of the account folder a save sits in.
///
/// `path` is the file's own path; only its folders can name the account.
/// Returns the 17 digits, or `None` when no folder on the path is a Steam
/// account.
pub fn owner_id_in_path(path: &str) -> Option<String> {
    let parts: Vec<&str> = path
        .split(['/', '\\'])
        .filter(|part| !part.is_empty())
        .collect();
    let folders = parts.split_last().map(|(_, rest)| rest).unwrap_or(&[]);
    folders
        .iter()
        .find(|part| is_steam_id64(part))
        .map(|part| (*part).to_string())
}

/// A player id as the save gives it: a string, or a whole JSON number.
///
/// serde_json keeps any whole number up to `u64::MAX` as an exact integer, so
/// a 17-digit id never goes through a float here. A number serde_json could
/// only keep as a float (a fraction, or more than 20 digits) is not trusted
/// as an id.
pub fn id_text(value: Option<&Value>) -> Option<String> {
    match value? {
        Value::String(text) => {
            let trimmed = text.trim();
            (!trimmed.is_empty()).then(|| trimmed.to_string())
        }
        Value::Number(number) => number
            .as_u64()
            .map(|id| id.to_string())
            .or_else(|| number.as_i64().map(|id| id.to_string())),
        _ => None,
    }
}

/// Whether two ids name the same player: as unsigned 64-bit integers when
/// both are numbers, else as text.
pub fn same_id(left: Option<&str>, right: Option<&str>) -> bool {
    let (Some(left), Some(right)) = (left, right) else {
        return false;
    };
    match (left.parse::<u64>(), right.parse::<u64>()) {
        (Ok(a), Ok(b)) => a == b,
        _ => left == right,
    }
}

/// Where the local player sits in `players`.
///
/// `owner_ids` lists who the local player may be, most trusted first.
/// Returns the first player a hint names; for a solo save the only player;
/// otherwise the first player, not known.
pub fn local_seat(players: &[Value], owner_ids: &[String]) -> Seat {
    if players.len() <= 1 {
        return Seat {
            index: 0,
            is_known: true,
        };
    }
    owner_ids
        .iter()
        .find_map(|owner| {
            players
                .iter()
                .position(|player| same_id(id_text(player.get("id")).as_deref(), Some(owner)))
        })
        .map(|index| Seat {
            index,
            is_known: true,
        })
        .unwrap_or(Seat {
            index: 0,
            is_known: false,
        })
}

/// The local player's row of one floor's `player_stats`.
///
/// A co-op floor has a row per player, each carrying that player's id as
/// `player_id`, and the rows are not promised to follow the player list's
/// order, so the id decides. A floor may hold fewer rows than players; a row
/// carrying another player's id is never taken for the local one's. The seat
/// decides only for rows that carry no id.
pub fn stats_row<'a>(
    point: &'a Value,
    player: &Value,
    seat: usize,
    is_coop: bool,
) -> Option<&'a Value> {
    let rows: Vec<&Value> = point
        .get("player_stats")
        .and_then(Value::as_array)
        .map(|rows| rows.iter().filter(|row| row.is_object()).collect())
        .unwrap_or_default();
    if !is_coop {
        return rows.first().copied();
    }
    let player_id = id_text(player.get("id"));
    if let Some(mine) = rows.iter().find(|row| {
        same_id(
            id_text(row.get("player_id")).as_deref(),
            player_id.as_deref(),
        )
    }) {
        return Some(mine);
    }
    let by_seat = rows.get(seat).or_else(|| rows.first()).copied()?;
    let is_someone_elses = id_text(by_seat.get("player_id")).is_some() && player_id.is_some();
    (!is_someone_elses).then_some(by_seat)
}

fn is_steam_id64(text: &str) -> bool {
    text.len() == STEAM_ID_LEN
        && text.starts_with(STEAM_ID_PREFIX)
        && text.bytes().all(|b| b.is_ascii_digit())
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    // Made-up SteamID64s. ME and NEIGHBOR differ only in the last digit and
    // round to the same f64, so a reader that compares ids as floats cannot
    // tell them apart.
    const ME: &str = "76561198000000043";
    const NEIGHBOR: &str = "76561198000000044";

    #[test]
    fn finds_the_account_folder_in_windows_and_unix_paths() {
        let windows = format!(
            r"C:\Users\player\AppData\Roaming\SlayTheSpire2\steam\{ME}\profile1\saves\history\1.run"
        );
        let unix = format!("/home/player/SlayTheSpire2/steam/{ME}/profile1/saves/history/1.run");
        assert_eq!(owner_id_in_path(&windows).as_deref(), Some(ME));
        assert_eq!(owner_id_in_path(&unix).as_deref(), Some(ME));
    }

    #[test]
    fn ignores_a_file_named_like_an_id_and_folders_that_are_not_steam_ids() {
        assert_eq!(owner_id_in_path(&format!("/saves/history/{ME}")), None);
        assert_eq!(
            owner_id_in_path("/steam/12345678901234567/profile1/1.run"),
            None
        );
        assert_eq!(
            owner_id_in_path("/steam/7656119800000004/profile1/1.run"),
            None
        );
    }

    #[test]
    fn reads_ids_from_strings_and_whole_numbers_but_not_floats() {
        assert_eq!(id_text(Some(&json!(" 42 "))).as_deref(), Some("42"));
        assert_eq!(id_text(Some(&json!(1))).as_deref(), Some("1"));
        assert_eq!(id_text(Some(&json!(1.5))), None);
        assert_eq!(id_text(Some(&json!(true))), None);
        assert_eq!(id_text(Some(&json!(""))), None);
        assert_eq!(id_text(None), None);
    }

    #[test]
    fn keeps_every_digit_of_a_17_digit_id_read_from_json() {
        let save: Value = serde_json::from_str(&format!(r#"{{"id": {NEIGHBOR}}}"#)).unwrap();
        assert_eq!(id_text(save.get("id")).as_deref(), Some(NEIGHBOR));
        assert!(!same_id(id_text(save.get("id")).as_deref(), Some(ME)));
    }

    #[test]
    fn compares_numbers_as_integers_and_everything_else_as_text() {
        assert!(same_id(Some("0042"), Some("42")));
        assert!(same_id(Some("abc"), Some("abc")));
        assert!(!same_id(Some("abc"), Some("abd")));
        assert!(!same_id(None, Some("42")));
    }

    #[test]
    fn a_solo_save_is_always_known() {
        let players = vec![json!({"id": 1})];
        assert_eq!(
            local_seat(&players, &[]),
            Seat {
                index: 0,
                is_known: true
            }
        );
    }

    #[test]
    fn a_floor_row_with_someone_elses_id_is_never_taken() {
        let me = json!({"id": ME.parse::<u64>().unwrap()});
        let point = json!({"player_stats": [{"player_id": NEIGHBOR.parse::<u64>().unwrap(), "current_hp": 9}]});
        assert!(stats_row(&point, &me, 0, true).is_none());
        let unlabeled = json!({"player_stats": [{"current_hp": 9}]});
        assert!(stats_row(&unlabeled, &me, 0, true).is_some());
    }
}
