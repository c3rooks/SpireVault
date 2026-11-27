// The app's commands, so capabilities can allow them by name
// (`allow-vault-host-message`, …). Tauri never lets a remote page such as
// app.spirevault.app reach a command that no capability allows it
// (capabilities/remote.json), and once this list exists the local windows
// need theirs too (capabilities/default.json).
const COMMANDS: &[&str] = &[
    "vault_host_message",
    "get_save_folder",
    "set_save_folder",
    "get_runs",
    "get_live_snapshot",
    "set_api_key",
    "get_api_key",
    "clear_api_keys",
    "show_overlay",
    "resize_overlay",
    "set_overlay_position",
    "show_main_window",
    "app_version",
];

fn main() {
    let manifest = tauri_build::AppManifest::new().commands(COMMANDS);
    tauri_build::try_build(tauri_build::Attributes::new().app_manifest(manifest))
        .expect("failed to run tauri-build");
}
