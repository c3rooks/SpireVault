// save_folder.rs
// ─────────────────────────────────────────────────────────────────────────────
// Where Slay the Spire 2 keeps its saves, and which files in there matter.
//
// The game's folder holds one folder per Steam account, each with up to three
// profiles:
//
//   %APPDATA%\SlayTheSpire2\
//     steam\<SteamID64>\profile1\saves\current_run.save   ← the run being played
//     steam\<SteamID64>\profile1\saves\history\<start>.run ← one per finished run
//     logs\  shader_cache\  vulkan\  …                    ← not saves
//
// The reader takes the whole game folder (or any folder inside it the player
// links), walks it, and leaves the account and profile to each file's path.
// On a Mac the same layout sits under ~/Library/Application Support, which
// lets this app be tried on a Mac against real saves.
// ─────────────────────────────────────────────────────────────────────────────

use std::ops::ControlFlow;
use std::path::{Path, PathBuf};
use std::time::SystemTime;

/// The game's own folder name under the platform's app-data folder.
const GAME_FOLDER: &str = "SlayTheSpire2";
/// Overrides the folder, as on the Mac app (tests, demos, odd installs).
const OVERRIDE_ENV: &str = "VAULT_SAVE_DIR";
/// Account → profile → saves → history is four levels below the game
/// folder; leave room for a player who links a folder above it.
const MAX_DEPTH: usize = 8;
/// No run is anywhere near this; it keeps a stray dump from being read.
const MAX_FILE_BYTES: u64 = 10 * 1024 * 1024;
/// Folders of the game's that never hold saves and change all the time.
const SKIPPED_DIRS: [&str; 4] = ["logs", "shader_cache", "vulkan", "localization_override"];
/// The file the game rewrites while a run is being played is
/// `current_run.save`; any `current_run*.save` counts, as the web reader
/// takes any file named like it.
const LIVE_SAVE_PREFIX: &str = "current_run";

/// The game's save folder on this computer, if the game has made one.
pub fn default_save_root() -> Option<PathBuf> {
    candidates().into_iter().find(|path| path.is_dir())
}

fn candidates() -> Vec<PathBuf> {
    let mut paths: Vec<PathBuf> = env_dir(OVERRIDE_ENV).into_iter().collect();
    #[cfg(target_os = "windows")]
    {
        paths.extend(env_dir("APPDATA").map(|dir| dir.join(GAME_FOLDER)));
        paths.extend(env_dir("LOCALAPPDATA").map(|dir| dir.join(GAME_FOLDER)));
    }
    #[cfg(target_os = "macos")]
    {
        paths.extend(
            env_dir("HOME").map(|home| home.join("Library/Application Support").join(GAME_FOLDER)),
        );
    }
    #[cfg(all(unix, not(target_os = "macos")))]
    {
        let data =
            env_dir("XDG_DATA_HOME").or_else(|| env_dir("HOME").map(|h| h.join(".local/share")));
        paths.extend(data.map(|dir| dir.join(GAME_FOLDER)));
    }
    paths
}

fn env_dir(name: &str) -> Option<PathBuf> {
    std::env::var_os(name)
        .filter(|value| !value.is_empty())
        .map(PathBuf::from)
}

/// Every finished run's file under `root`, in path order.
pub fn run_files(root: &Path) -> Vec<PathBuf> {
    let mut files = Vec::new();
    let _ = walk(root, 0, &mut |path| {
        if is_run_file(path) && size_ok(path) {
            files.push(path.to_path_buf());
        }
        ControlFlow::Continue(())
    });
    files.sort();
    files
}

/// Whether `root` holds any of the game's saves: a run, or a profile's own
/// save (`…\profile1\saves\progress.save`, which every profile has before
/// its first run). Stops at the first one found.
pub fn has_saves(root: &Path) -> bool {
    let mut found = false;
    let _ = walk(root, 0, &mut |path| {
        found = is_run_file(path) || is_profile_save(path);
        if found {
            ControlFlow::Break(())
        } else {
            ControlFlow::Continue(())
        }
    });
    found
}

/// A `.save` in a profile's `saves` folder, not some other game's save.
fn is_profile_save(path: &Path) -> bool {
    let name_of = |p: Option<&Path>| {
        p.and_then(Path::file_name)
            .map(|n| n.to_string_lossy().to_ascii_lowercase())
            .unwrap_or_default()
    };
    let is_save = path
        .extension()
        .and_then(|ext| ext.to_str())
        .is_some_and(|ext| ext.eq_ignore_ascii_case("save"));
    let folder = path.parent();
    is_save
        && name_of(folder) == "saves"
        && name_of(folder.and_then(Path::parent)).starts_with("profile")
}

/// The most recently written `current_run.save` under `root`: with several
/// accounts or profiles, the one being played is the one written last.
pub fn live_save(root: &Path) -> Option<PathBuf> {
    let mut newest: Option<(SystemTime, PathBuf)> = None;
    let _ = walk(root, 0, &mut |path| {
        if !is_live_save(path) {
            return ControlFlow::Continue(());
        }
        let modified = std::fs::metadata(path)
            .and_then(|m| m.modified())
            .unwrap_or(SystemTime::UNIX_EPOCH);
        if newest.as_ref().is_none_or(|(when, _)| modified > *when) {
            newest = Some((modified, path.to_path_buf()));
        }
        ControlFlow::Continue(())
    });
    newest.map(|(_, path)| path)
}

/// A finished run: `<start>.run`, not the game's `<start>.run.backup`.
pub fn is_run_file(path: &Path) -> bool {
    path.extension()
        .and_then(|ext| ext.to_str())
        .is_some_and(|ext| ext.eq_ignore_ascii_case("run"))
}

/// `current_run.save` (or another `current_run*.save`), not its `.backup`.
pub fn is_live_save(path: &Path) -> bool {
    let Some(name) = path.file_name().and_then(|name| name.to_str()) else {
        return false;
    };
    let name = name.to_ascii_lowercase();
    name.starts_with(LIVE_SAVE_PREFIX) && name.ends_with(".save")
}

fn size_ok(path: &Path) -> bool {
    std::fs::metadata(path).is_ok_and(|m| m.len() <= MAX_FILE_BYTES)
}

/// Calls `visit` with every file under `dir`, skipping hidden entries and the
/// game's non-save folders, until `visit` breaks. Follows links, bounded by
/// `MAX_DEPTH`.
fn walk(
    dir: &Path,
    depth: usize,
    visit: &mut dyn FnMut(&Path) -> ControlFlow<()>,
) -> ControlFlow<()> {
    let Ok(entries) = std::fs::read_dir(dir) else {
        return ControlFlow::Continue(());
    };
    for entry in entries.flatten() {
        let path = entry.path();
        let name = entry.file_name();
        let name = name.to_string_lossy();
        if name.starts_with('.') {
            continue;
        }
        if path.is_dir() {
            let skipped = SKIPPED_DIRS.iter().any(|d| name.eq_ignore_ascii_case(d));
            if depth < MAX_DEPTH && !skipped {
                walk(&path, depth + 1, visit)?;
            }
        } else {
            visit(&path)?;
        }
    }
    ControlFlow::Continue(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;

    const ME: &str = "76561198000000043";

    fn temp_root(tag: &str) -> PathBuf {
        let root = std::env::temp_dir().join(format!(
            "vault-save-folder-{tag}-{}-{:?}",
            std::process::id(),
            std::time::SystemTime::now()
        ));
        fs::create_dir_all(&root).unwrap();
        root
    }

    fn touch(root: &Path, rel: &str) -> PathBuf {
        let path = root.join(rel);
        fs::create_dir_all(path.parent().unwrap()).unwrap();
        fs::write(&path, "{}").unwrap();
        path
    }

    #[test]
    fn finds_runs_in_every_account_and_profile_but_not_backups_or_logs() {
        let root = temp_root("runs");
        let solo = touch(
            &root,
            &format!("steam/{ME}/profile1/saves/history/1795000000.run"),
        );
        let second = touch(
            &root,
            &format!("steam/{ME}/profile2/saves/history/1795000100.run"),
        );
        touch(
            &root,
            &format!("steam/{ME}/profile1/saves/history/1795000000.run.backup"),
        );
        touch(&root, &format!("steam/{ME}/profile1/saves/progress.save"));
        touch(&root, "logs/old.run");
        touch(&root, ".hidden/1.run");

        assert_eq!(run_files(&root), vec![solo, second]);
        fs::remove_dir_all(&root).unwrap();
    }

    #[test]
    fn takes_the_live_save_written_last() {
        let root = temp_root("live");
        let older = touch(
            &root,
            &format!("steam/{ME}/profile1/saves/current_run.save"),
        );
        let newer = touch(
            &root,
            &format!("steam/{ME}/profile2/saves/current_run.save"),
        );
        let past = SystemTime::now() - std::time::Duration::from_secs(3600);
        fs::File::options()
            .write(true)
            .open(&older)
            .unwrap()
            .set_modified(past)
            .unwrap();

        assert_eq!(live_save(&root), Some(newer));
        fs::remove_dir_all(&root).unwrap();
    }

    #[test]
    fn a_folder_with_no_saves_has_no_runs_and_no_live_save() {
        let root = temp_root("empty");
        assert!(run_files(&root).is_empty());
        assert_eq!(live_save(&root), None);
        assert!(run_files(&root.join("missing")).is_empty());
        assert!(!has_saves(&root));
        fs::remove_dir_all(&root).unwrap();
    }

    #[test]
    fn a_profile_with_no_runs_yet_still_has_saves_and_a_random_folder_does_not() {
        let root = temp_root("has-saves");
        touch(&root, "Documents/notes.txt");
        touch(&root, "Documents/My Games/Other/saves/slot1.save");
        assert!(!has_saves(&root), "another game's save is not ours");
        touch(&root, &format!("steam/{ME}/profile1/saves/progress.save"));
        assert!(has_saves(&root));
        fs::remove_dir_all(&root).unwrap();
    }

    #[test]
    fn any_current_run_save_is_live_but_its_backup_is_not() {
        assert!(is_live_save(Path::new("saves/current_run.save")));
        assert!(is_live_save(Path::new("saves/Current_Run_MP.save")));
        assert!(!is_live_save(Path::new("saves/current_run.save.backup")));
        assert!(!is_live_save(Path::new("saves/progress.save")));
    }
}
