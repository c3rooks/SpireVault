// history-store.js
// =========================================================================
// IndexedDB-backed persistence for the user's uploaded `history.json`.
//
// Storage keys
// ------------
// Guests:     "current"
// Signed-in:  "current:<steamID>"
//
// Per-Steam-ID keying ensures a shared browser (kiosk, public PC, family
// machine) never leaks one user's run history to the next person who
// signs in with a different account. Guests still use the legacy key so
// drag-and-drop without a login keeps working.
//
// The active key is set at boot via `setActiveSteamID(id)`. If no Steam
// ID is set, all reads/writes fall through to the legacy `"current"`
// key. Migration: on first signed-in read, if the per-Steam-ID record
// is empty AND the legacy `"current"` record has data, we copy the
// legacy record forward (without deleting it — preserves the legacy
// path for the same browser used in guest mode again later).
//
// The first game's runs sit beside these under the same rules, on names of
// their own ("current.sts1", "current.sts1:<steamID>", and its own folder
// link), so the two games never mix (lib/game.js).
//
// Why IndexedDB and not localStorage?
//   `history.json` for an active player can blow past 5 MB in a hurry; that's
//   right at the localStorage ceiling on most browsers. IndexedDB is the only
//   cross-browser story for "blob of arbitrary JSON, read once on boot".
// =========================================================================

import { GAME, IS_FIRST_GAME, gameKey } from "./game.js?v=14";
import { joinRuns } from "./run-copies.js?v=12";

const DB_NAME = "vault-web";
const DB_VERSION = 2;
const STORE = "history";
const HANDLES_STORE = "handles";
/** Runs saved signed out. @param {import("./game.js").GameNumber} [game] */
const guestKey = (game = GAME) => gameKey("current", game);
/** Runs saved under an account. @param {string} steamID @param {import("./game.js").GameNumber} [game] */
const accountKey = (steamID, game = GAME) => `${guestKey(game)}:${steamID}`;
const HANDLE_FILE = "history-file";
const HANDLE_KEY = gameKey(HANDLE_FILE);
/** Saved `FileSystemDirectoryHandle` from showDirectoryPicker — enables silent re-scan. */
const HANDLE_DIR = "history-directory";
const HANDLE_KEY_DIR = gameKey(HANDLE_DIR);

let activeSteamID = null;
/** The account whose runs a signed-out visitor still sees on this device
 *  after a sign-in lapsed (an expired session, a rejected token): the last
 *  account signed in here. script.js sets it from localStorage and clears
 *  it on a deliberate sign-out, which is what keeps a shared computer
 *  private. Never used while someone is signed in. */
let fallbackSteamID = null;
/** True when the last loadHistory() answered from the fallback account. */
let servedFallback = false;

/** Set the Steam ID used to scope history reads/writes. Call after
 *  successful sign-in (or with `null` on sign-out). Idempotent. */
export function setActiveSteamID(steamID) {
  activeSteamID = steamID && /^\d{17}$/.test(steamID) ? steamID : null;
}

/** Set (or clear with `null`) the lapsed account whose runs a signed-out
 *  visitor still sees. Idempotent. */
export function setFallbackSteamID(steamID) {
  fallbackSteamID = steamID && /^\d{17}$/.test(steamID) ? steamID : null;
}

/** Whether the last loadHistory() returned the lapsed account's runs. */
export function loadedFromFallback() {
  return servedFallback;
}

/** Resolve the IDB key for the active scope. @param {import("./game.js").GameNumber} [game] */
function activeHistoryKey(game = GAME) {
  return activeSteamID ? accountKey(activeSteamID, game) : guestKey(game);
}

function open() {
  return new Promise((resolve, reject) => {
    const r = indexedDB.open(DB_NAME, DB_VERSION);
    r.onerror = () => reject(r.error);
    r.onupgradeneeded = (event) => {
      const db = r.result;
      if (!db.objectStoreNames.contains(STORE)) {
        db.createObjectStore(STORE);
      }
      if (event.oldVersion < 2 && !db.objectStoreNames.contains(HANDLES_STORE)) {
        db.createObjectStore(HANDLES_STORE);
      }
    };
    r.onsuccess = () => resolve(r.result);
  });
}

/** @param {any} record @param {import("./game.js").GameNumber} [game] the game the runs are from */
export async function saveHistory(record, game = GAME) {
  const key = activeHistoryKey(game);
  const db = await open();
  await new Promise((res, rej) => {
    const tx = db.transaction(STORE, "readwrite");
    tx.objectStore(STORE).put(record, key);
    // `oncomplete` is the only signal that data is durably committed.
    // `onerror` and `onabort` both indicate the write was rolled back
    // (quota exceeded, low storage, browser killed the txn, …) so
    // we surface them as rejected promises and the caller can warn
    // the user instead of pretending the save succeeded.
    tx.oncomplete = () => res();
    tx.onerror    = () => rej(tx.error || new Error("saveHistory tx errored"));
    tx.onabort    = () => rej(tx.error || new Error("saveHistory tx aborted"));
  });
  db.close();
}

/** @param {any} record @returns {number} */
function runCount(record) {
  return Array.isArray(record?.runs) ? record.runs.length : 0;
}

/**
 * Reads one history record; null when there is none. Rejects when the store
 * cannot be read: whoever adds to a record must not take that for "empty".
 * @param {string} key @returns {Promise<any>}
 */
async function readRecord(key) {
  const db = await open();
  try {
    return await new Promise((res, rej) => {
      const req = db.transaction(STORE, "readonly").objectStore(STORE).get(key);
      req.onsuccess = () => res(req.result ?? null);
      req.onerror = () => rej(req.error);
    });
  } finally {
    db.close();
  }
}

/** The same, for a page that shows what it can. @param {string} key */
const readRecordIfAble = (key) => readRecord(key).catch(() => null);

/**
 * Several saved records as one: every run in any of them.
 * @param {any[]} records most trusted first; null for one that is not there
 */
export function joinRecords(records) {
  const holding = records.filter((record) => runCount(record) > 0);
  if (holding.length < 2) return holding[0] ?? records.find(Boolean) ?? null;
  return { ...holding[0], runs: joinRuns(holding.map((record) => record.runs)) };
}

/**
 * Every run this browser holds of a game: the account's (or, signed out, the
 * lapsed account's) and those saved without one.
 * @param {import("./game.js").GameNumber} game
 */
export async function peekHistory(game) {
  const accounts = [activeSteamID ?? fallbackSteamID].filter(Boolean).map((id) => accountKey(id, game));
  return joinRecords(await Promise.all([...accounts, guestKey(game)].map(readRecord)));
}

export async function loadHistory() {
  servedFallback = false;
  const key = activeHistoryKey();
  const db = await open();
  const value = await new Promise((res, rej) => {
    const tx = db.transaction(STORE, "readonly");
    const req = tx.objectStore(STORE).get(key);
    req.onsuccess = () => res(req.result ?? null);
    req.onerror = () => rej(req.error);
  });
  db.close();
  if (!activeSteamID) {
    // Signed out. A lapsed sign-in must not hide runs this device saved
    // under that account: show whichever holds more, theirs or the guest's.
    if (!fallbackSteamID) return value;
    const lapsed = await readRecordIfAble(accountKey(fallbackSteamID));
    if (IS_FIRST_GAME) {
      servedFallback = runCount(lapsed) > 0;
      return joinRecords([value, lapsed]);
    }
    if (runCount(lapsed) > runCount(value)) {
      servedFallback = true;
      return lapsed;
    }
    return value;
  }
  // The first game's runs are only ever in this browser, a folder or a few at
  // a time: whatever either record holds is shown.
  if (IS_FIRST_GAME) return joinRecords([value, await readRecordIfAble(guestKey())]);
  // Signed-in path: prefer the richer record across scoped+legacy. This
  // fixes the "stuck at 1 run" class where an old scoped snapshot exists
  // but the user later imported a much larger set under legacy scope.
  const legacy = await readRecordIfAble(guestKey());

  const scopedRuns = Array.isArray(value?.runs) ? value.runs.length : 0;
  const legacyRuns = Array.isArray(legacy?.runs) ? legacy.runs.length : 0;
  if (!value) return legacy;
  if (legacyRuns > scopedRuns) return legacy;
  return value;
}

/** Clear the history record under the **active scope**. Defaults to
 *  the active scope (Steam-keyed when signed in, legacy otherwise).
 *  Pass `{ allScopes: true }` to wipe every history record (used on
 *  sign-out so a shared browser cannot leak one user's runs to the
 *  next signed-in user), or `{ includeFallback: true }` to also clear a
 *  lapsed account's runs shown to a signed-out visitor. */
export async function clearHistory(opts = {}) {
  const db = await open();
  await new Promise((res, rej) => {
    const tx = db.transaction(STORE, "readwrite");
    const store = tx.objectStore(STORE);
    if (opts.allScopes) {
      // Wipe every record in the store — both the legacy "current"
      // and any "current:<steamID>" entries from prior sessions.
      const req = store.openCursor();
      req.onsuccess = (ev) => {
        const cur = ev.target.result;
        if (cur) { cur.delete(); cur.continue(); }
      };
      req.onerror = () => rej(req.error);
    } else {
      store.delete(activeHistoryKey());
      // "Clear my runs" while signed out also clears the lapsed account's
      // runs being shown, or they would come straight back on reload.
      if (opts.includeFallback && !activeSteamID && fallbackSteamID) store.delete(accountKey(fallbackSteamID));
      // Likewise the first game's runs saved before signing in, which are on screen with the account's.
      if (opts.includeFallback && IS_FIRST_GAME) store.delete(guestKey());
    }
    tx.oncomplete = res;
    tx.onerror = () => rej(tx.error);
  });
  db.close();
}

// =========================================================================
// FileSystemAccess handle persistence (Chromium browsers only)
//
// When the user picks history.json via showOpenFilePicker(), we stash the
// returned FileSystemFileHandle. When they pick a save folder via
// showDirectoryPicker(), we store the FileSystemDirectoryHandle instead.
// Only one anchor is active at a time (folder import clears the file key
// and vice versa). On future visits we can re-read with queryPermission
// / requestPermission instead of forcing a new picker every time.
//
// Handles are structured-cloneable across IndexedDB. They survive page
// reloads, but the *permission* attached to them is per-origin and may
// return to "prompt" until the user grants again.
// =========================================================================

/** @param {FileSystemFileHandle} handle @param {import("./game.js").GameNumber} [game] whose saves it is */
export async function saveHandle(handle, game = GAME) {
  const db = await open();
  await new Promise((res, rej) => {
    const tx = db.transaction(HANDLES_STORE, "readwrite");
    const store = tx.objectStore(HANDLES_STORE);
    store.put(handle, gameKey(HANDLE_FILE, game));
    store.delete(gameKey(HANDLE_DIR, game));
    tx.oncomplete = () => res();
    tx.onerror    = () => rej(tx.error || new Error("saveHandle tx errored"));
    tx.onabort    = () => rej(tx.error || new Error("saveHandle tx aborted"));
  });
  db.close();
}

export async function loadHandle() {
  const db = await open();
  const value = await new Promise((res, rej) => {
    const tx = db.transaction(HANDLES_STORE, "readonly");
    const req = tx.objectStore(HANDLES_STORE).get(HANDLE_KEY);
    req.onsuccess = () => res(req.result ?? null);
    req.onerror = () => rej(req.error);
  });
  db.close();
  return value;
}

export async function clearHandle() {
  const db = await open();
  await new Promise((res, rej) => {
    const tx = db.transaction(HANDLES_STORE, "readwrite");
    tx.objectStore(HANDLES_STORE).delete(HANDLE_KEY);
    tx.oncomplete = res;
    tx.onerror = () => rej(tx.error);
  });
  db.close();
}

/** @param {FileSystemDirectoryHandle} handle @param {import("./game.js").GameNumber} [game] whose saves it holds */
export async function saveDirectoryHandle(handle, game = GAME) {
  const db = await open();
  await new Promise((res, rej) => {
    const tx = db.transaction(HANDLES_STORE, "readwrite");
    const store = tx.objectStore(HANDLES_STORE);
    store.put(handle, gameKey(HANDLE_DIR, game));
    store.delete(gameKey(HANDLE_FILE, game));
    tx.oncomplete = () => res();
    tx.onerror    = () => rej(tx.error || new Error("saveDirectoryHandle tx errored"));
    tx.onabort    = () => rej(tx.error || new Error("saveDirectoryHandle tx aborted"));
  });
  db.close();
}

export async function loadDirectoryHandle() {
  const db = await open();
  const value = await new Promise((res, rej) => {
    const tx = db.transaction(HANDLES_STORE, "readonly");
    const req = tx.objectStore(HANDLES_STORE).get(HANDLE_KEY_DIR);
    req.onsuccess = () => res(req.result ?? null);
    req.onerror = () => rej(req.error);
  });
  db.close();
  return value;
}

export async function clearDirectoryHandle() {
  const db = await open();
  await new Promise((res, rej) => {
    const tx = db.transaction(HANDLES_STORE, "readwrite");
    tx.objectStore(HANDLES_STORE).delete(HANDLE_KEY_DIR);
    tx.oncomplete = res;
    tx.onerror = () => rej(tx.error);
  });
  db.close();
}

/**
 * Browser feature detection for File System Access API.
 * Returns true on Chromium browsers (Chrome, Edge, Brave, Opera, Arc),
 * false on Safari and Firefox.
 */
export function supportsFSA() {
  return typeof window !== "undefined" && "showOpenFilePicker" in window;
}
