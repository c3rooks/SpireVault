// sts1-empty.js
// =========================================================================
// The classic look's "no runs yet" page for the first game. The buttons and
// the copy control keep the classic data-action names, so renderStatsTab's
// wiring serves them (the new look's page is lib/ui/views-empty.js).
// =========================================================================

/** The spots Steam usually keeps the first game in, beside the default one. */
export const ALT_FOLDERS = Object.freeze({
  mac: Object.freeze([
    Object.freeze({ label: "Steam library on another disk", path: "/Volumes/<your-disk>/SteamLibrary/steamapps/common/SlayTheSpire" }),
  ]),
  windows: Object.freeze([
    Object.freeze({ label: "Steam library on D:", path: "D:\\SteamLibrary\\steamapps\\common\\SlayTheSpire" }),
    Object.freeze({ label: "Steam library on E:", path: "E:\\SteamLibrary\\steamapps\\common\\SlayTheSpire" }),
  ]),
  linux: Object.freeze([
    Object.freeze({ label: "Steam library (HOME)", path: "~/.local/share/Steam/steamapps/common/SlayTheSpire" }),
    Object.freeze({ label: "SD card (Steam Deck)", path: "/run/media/mmcblk0p1/steamapps/common/SlayTheSpire" }),
  ]),
});

/**
 * @param {{ path: string, hasDirPicker: boolean, esc: (text: string) => string }} model
 *   path: the game's folder on this computer, "" on a phone
 */
export function emptyHtml({ path, hasDirPicker, esc }) {
  const pathBlock = path
    ? `
      <div class="empty-state-path">
        <span class="path-label">Your Slay the Spire folder</span>
        <code class="path-value">${esc(path)}</code>
        <button class="btn-ghost btn-sm" type="button" data-action="copy-alt-path" data-path="${esc(path)}">Copy path</button>
      </div>
      <p class="empty-state-tip muted">In Steam, right-click Slay the Spire, then Manage, then Browse local files: that opens the same folder.</p>`
    : `<p class="empty-state-tip muted">The runs are on the computer you play on. Open SpireVault there to bring them in.</p>`;
  return `
    <div class="empty-state">
      <h2>Bring in your Slay the Spire climbs</h2>
      <p>The game keeps one <code>.run</code> file per climb in its own folder. Point us at it, or drag it onto this page, and we read every one. They stay in this browser.</p>
      <div class="empty-state-actions">
        <button class="btn-primary" type="button" data-action="${hasDirPicker ? "scan" : "upload"}">Find my runs</button>
      </div>
      ${pathBlock}
    </div>`;
}
