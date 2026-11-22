// folder_pref.rs
// ─────────────────────────────────────────────────────────────────────────────
// Remembers a save folder the player linked by hand ("Link saves"), so it is
// still the one read after the app restarts. Without one, the app reads the
// game's own folder (`save_folder::default_save_root`).
// ─────────────────────────────────────────────────────────────────────────────

use std::path::{Path, PathBuf};

const FILE_NAME: &str = "save-folder.txt";

/// The linked folder kept in `config_dir`, if there is one and it still exists.
pub fn load(config_dir: &Path) -> Option<PathBuf> {
    let text = std::fs::read_to_string(config_dir.join(FILE_NAME)).ok()?;
    let folder = PathBuf::from(text.trim());
    folder.is_dir().then_some(folder)
}

/// Keep `folder` as the linked save folder.
pub fn save(config_dir: &Path, folder: &Path) -> std::io::Result<()> {
    std::fs::create_dir_all(config_dir)?;
    std::fs::write(
        config_dir.join(FILE_NAME),
        folder.to_string_lossy().as_bytes(),
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_linked_folder_survives_a_restart_until_it_is_gone() {
        let config = std::env::temp_dir().join(format!("vault-folder-pref-{}", std::process::id()));
        let saves = config.join("saves");
        std::fs::create_dir_all(&saves).unwrap();

        assert_eq!(load(&config), None);
        save(&config, &saves).unwrap();
        assert_eq!(load(&config), Some(saves.clone()));

        std::fs::remove_dir_all(&saves).unwrap();
        assert_eq!(load(&config), None, "a folder that went away is not used");
        std::fs::remove_dir_all(&config).unwrap();
    }
}
