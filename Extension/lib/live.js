// The run in progress: finds the live save, reads it only when it changed,
// and removes what the game does not show the player before handing it on.
// Pure like lib/sync.js: the service worker passes in how to read a URL.

import { LIVE_FILE, LIVE_KEY, accountUrl, savesUrl, liveFileUrl } from "./paths.js";
import { locateSaves, listProfiles, listDir } from "./sync.js";

/** A live save is about 55 KB; anything far past that is not one. */
export const MAX_LIVE_BYTES = 2 * 1024 * 1024;

/**
 * Removes everything in the save that tells the player something the game
 * does not show them yet: the random-number state, the relic order to come,
 * the encounters and events lined up for each act, and the maps of acts not
 * reached. Keeps the act's boss and ancient, which the game draws on the map.
 * Returns a new object; `raw` is not changed. The page runs the same cleaning
 * again (Web/lib/live-run-model.js); both are checked by the tests.
 * @param {any} raw
 */
export function sanitizeLiveSave(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const actIndex = Number.isInteger(raw.current_act_index) ? raw.current_act_index : 0;
  const { rng, odds, relic_grab_bag, shared_relic_grab_bag, ...rest } = raw;
  const players = Array.isArray(raw.players)
    ? raw.players.map((player) => {
        if (!player || typeof player !== "object") return player;
        const { rng: _r, odds: _o, relic_grab_bag: _g, unlock_state: _u, ...kept } = player;
        return kept;
      })
    : raw.players;
  const acts = Array.isArray(raw.acts)
    ? raw.acts.map((act, index) => {
        if (!act || typeof act !== "object") return act;
        const kept = { id: act.id };
        if (index === actIndex && act.saved_map) kept.saved_map = act.saved_map;
        if (index === actIndex && act.rooms) {
          const rooms = {};
          if (typeof act.rooms.boss_id === "string") rooms.boss_id = act.rooms.boss_id;
          if (typeof act.rooms.ancient_id === "string") rooms.ancient_id = act.rooms.ancient_id;
          kept.rooms = rooms;
        }
        return kept;
      })
    : raw.acts;
  return { ...rest, players, acts };
}

/**
 * The newest live save of this account, across its profiles and the modded set.
 * @returns {Promise<null | { key: string, size: number, mtime: number }>}
 */
async function findLiveSave(readUrl, accountDirUrl) {
  let newest = null;
  for (const profileKey of await listProfiles(readUrl, accountDirUrl)) {
    const entries = await listDir(readUrl, savesUrl(accountDirUrl, profileKey));
    if (!entries) continue;
    for (const entry of entries) {
      if (entry.isDir || !LIVE_FILE.test(entry.name)) continue;
      const found = { key: `${profileKey}/saves/${entry.name}`, size: entry.size, mtime: entry.mtime };
      if (!newest || found.mtime > newest.mtime) newest = found;
    }
  }
  return newest;
}

/** A player id of 16 to 20 digits (a co-op Steam ID) after an id key: JSON.parse would drop its last digits. */
const BIG_ID = /("(?:net_id|id|player_id)"\s*:\s*)(\d{16,20})(?=\s*[,}\]])/g;

/** Save text with its long player ids quoted, so every digit survives JSON.parse. */
export function keepBigIds(text) {
  return text.replace(BIG_ID, '$1"$2"');
}

/**
 * One answer to the page's "where is the run?".
 *   none  no run in progress
 *   same  the page already has this version (key, size and time unchanged)
 *   busy  caught while the game was writing it: ask again in a moment
 *   live  the cleaned save, with where and when it was written
 * @param {import("./sync.js").Deps} deps
 * @param {{ steamId: string, known: null | { key: string, size: number, mtime: number } }} request
 */
export async function liveOnce(deps, request) {
  const located = await locateSaves(deps, request.steamId);
  if (!located.ok) return { ok: false, reason: located.reason };
  const accountDirUrl = accountUrl(located.rootUrl, located.steamId);
  const found = await findLiveSave(deps.readUrl, accountDirUrl);
  if (!found || !LIVE_KEY.test(found.key) || found.size > MAX_LIVE_BYTES || found.size === 0) return { ok: true, state: "none" };
  const known = request.known;
  if (known && known.key === found.key && known.size === found.size && known.mtime === found.mtime) {
    return { ok: true, state: "same", key: found.key, size: found.size, mtime: found.mtime };
  }
  const url = liveFileUrl(accountDirUrl, found.key);
  const res = url ? await deps.readUrl(url) : { ok: false };
  if (!res.ok || res.text.length === 0 || res.text.length > MAX_LIVE_BYTES) return { ok: true, state: "busy" };
  let parsed;
  try { parsed = JSON.parse(keepBigIds(res.text)); } catch { return { ok: true, state: "busy" }; }
  const save = sanitizeLiveSave(parsed);
  if (!save) return { ok: true, state: "busy" };
  return { ok: true, state: "live", key: found.key, size: found.size, mtime: found.mtime, steamId: located.steamId || "", save };
}
