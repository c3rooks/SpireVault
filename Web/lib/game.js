// game.js
// =========================================================================
// Which of the two games this page shows.
//
// SpireVault keeps Slay the Spire and Slay the Spire 2 apart: one page shows
// one game, with its own runs, art, climbers and rules, and the two logos in
// the sidebar switch between them (a page load). The boot script in
// index.html decides before first paint and writes <html data-game>; this
// module only reads it, so nothing can disagree about which game it is.
//
// Slay the Spire's runs live in this browser only: no Steam copy, no co-op,
// no Highlights, no SpireVault Sync. The desktop apps and the overlay always show
// Slay the Spire 2.
//
// Pure apart from showGame(). Web/scripts/verify-game-shelves.mjs runs it in
// Node, where there is no page and the game is Slay the Spire 2.
// =========================================================================

/** @typedef {1 | 2} GameNumber */

/**
 * @typedef {Object} GameFacts
 * @property {string} title
 * @property {string} short           what players call it in a tight line
 * @property {string} logo            the game's own logo
 * @property {{ width: number, height: number }} logoSize
 * @property {readonly string[]} roster
 * @property {number} maxAscension
 * @property {string} assetBase
 * @property {string} saveFolder      the folder to pick or drag in, as the player sees it
 * @property {{ mac: string, win: string, linux: string }} savePaths
 */

const STORAGE_GAME = "vault.web.game";

/** Tabs the first game leaves out. Highlights is there because its runs are Slay the Spire 2's, and would be drawn with the first game's art. */
const ONLY_IN_TWO = Object.freeze(["coop", "highlights", "beta", "overlay"]);

/** @type {Readonly<Record<GameNumber, GameFacts>>} */
export const GAMES = Object.freeze({
  1: Object.freeze({
    title: "Slay the Spire",
    short: "Slay the Spire",
    logo: "/assets/sts1/logos/one.webp",
    logoSize: Object.freeze({ width: 340, height: 275 }),
    roster: Object.freeze(["ironclad", "silent", "defect", "watcher"]),
    maxAscension: 20,
    assetBase: "/assets/sts1",
    saveFolder: "SlayTheSpire",
    savePaths: Object.freeze({
      mac: "~/Library/Application Support/Steam/steamapps/common/SlayTheSpire",
      win: "C:\\Program Files (x86)\\Steam\\steamapps\\common\\SlayTheSpire",
      linux: "~/.steam/steam/steamapps/common/SlayTheSpire",
    }),
  }),
  2: Object.freeze({
    title: "Slay the Spire 2",
    short: "STS2",
    logo: "/assets/sts1/logos/two.webp",
    logoSize: Object.freeze({ width: 320, height: 180 }),
    roster: Object.freeze(["ironclad", "silent", "defect", "regent", "necrobinder", "fool"]),
    maxAscension: 10,
    assetBase: "/assets/sts2",
    saveFolder: "SlayTheSpire2",
    savePaths: Object.freeze({
      mac: "~/Library/Application Support/SlayTheSpire2",
      win: "%APPDATA%\\SlayTheSpire2",
      linux: "~/.local/share/SlayTheSpire2",
    }),
  }),
});

/** The game on this page. @type {GameNumber} */
export const GAME = globalThis.document?.documentElement?.getAttribute("data-game") === "1" ? 1 : 2;

/** Whether this page shows the first game. */
export const IS_FIRST_GAME = GAME === 1;

/** The facts of the game on this page. */
export const THIS_GAME = GAMES[GAME];

/** @param {GameNumber} [game] @returns {GameNumber} */
export function otherGame(game = GAME) {
  return game === 1 ? 2 : 1;
}

/**
 * A storage key that each game keeps for itself. Slay the Spire 2 keeps the
 * name it always had, so nobody's saved settings move.
 * @param {string} key @param {GameNumber} [game]
 */
export function gameKey(key, game = GAME) {
  return game === 1 ? `${key}.sts1` : key;
}

/** Which game a loaded run belongs to; its id says so (lib/sts1-run-parser.js). @param {{ id?: unknown }} run @returns {GameNumber} */
export function gameOfRun(run) {
  return String(run?.id ?? "").startsWith("s1-") ? 1 : 2;
}

/** The name an event is counted under: imports of the first game apart, so they never pass for Slay the Spire 2's. @param {string} reason @param {GameNumber} [game] */
export function countedAs(reason, game = GAME) {
  return game === 1 && reason.startsWith("ingest-") ? `sts1-${reason}` : reason;
}

/** The side this visitor chose or looked at last, or null when they never did. @returns {GameNumber | null} */
export function chosenGame() {
  try {
    const stored = window.localStorage.getItem(STORAGE_GAME);
    return stored === "1" ? 1 : stored === "2" ? 2 : null;
  } catch {
    return null; // no storage to ask
  }
}

/** Open on this game next time. @param {GameNumber} game */
export function rememberGame(game) {
  try { window.localStorage.setItem(STORAGE_GAME, String(game)); } catch { /* private mode: the address carries it */ }
}

/** Whether a tab exists for a game. @param {string} tab @param {GameNumber} [game] */
export function hasTab(tab, game = GAME) {
  return game === 2 || !ONLY_IN_TWO.includes(tab);
}

/** Whether this page can show both games (the apps and the overlay show only the second). */
export function canSwitchGame() {
  const root = globalThis.document?.documentElement;
  return root?.getAttribute("data-host") === "web" && !globalThis.window?.__VAULT_OVERLAY__;
}

/**
 * Turn to a game: remember it and load its side.
 * @param {GameNumber} game @param {string} [tab] a tab to open there; the current one when left out
 */
export function showGame(game, tab = "") {
  rememberGame(game);
  const query = new URLSearchParams();
  query.set("game", String(game));
  if (tab && hasTab(tab, game)) query.set("tab", tab);
  window.location.assign(`/?${query}`);
}
