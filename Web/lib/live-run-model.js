// The run in progress, as plain data: what the "Climbing now" strip on
// Overview shows. Pure (no DOM, no fetch), so it is checked in Node
// (scripts/verify-live-run.mjs).
//
// Input is the game's own live save (`current_run.save`, or
// `current_run_mp.save` in co-op), handed over by the SpireVault Sync
// extension after the future-knowledge fields are removed (see
// sanitizeLiveSave), plus the player's finished runs for the "From your
// runs" lines.

import { sameId } from "./run-owner.js?v=1";

/** A save not rewritten for this long means the game is closed or idle: the run is paused, not live. */
export const PAUSED_AFTER_MS = 10 * 60_000;

/** Fewer runs than this with a climber and the history lines stay hidden (one run is not a pattern). */
export const MIN_RUNS_FOR_LINES = 8;

/**
 * Removes everything in the save that tells the player something the game
 * does not show them yet: the random-number state, the relic order to come,
 * the encounters and events lined up for each act, and the maps of acts not
 * reached. What remains is what the game itself puts on screen.
 * Returns a new object; `raw` is not changed.
 * @param {any} raw the parsed save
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
        // The map of the act you are in is on screen in the game; the next acts' maps are not.
        if (index === actIndex && act.saved_map) kept.saved_map = act.saved_map;
        // Only the boss and the ancient of the act you are in: the game draws both on the map.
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

/** "ACT.OVERGROWTH" → "Overgrowth". */
export function actName(id) {
  const core = String(id || "").replace(/^ACT\./i, "");
  if (!core) return "";
  return core.toLowerCase().split("_").map((w) => (w ? w[0].toUpperCase() + w.slice(1) : "")).join(" ");
}

/** "POTION.WEAK_POTION" → "Weak Potion". */
export function potionName(id) {
  const core = String(id || "").replace(/^POTION\./i, "");
  return core.toLowerCase().split("_").map((w) => (w ? w[0].toUpperCase() + w.slice(1) : "")).join(" ");
}

/** "ENCOUNTER.VANTOM_BOSS" → "vantom": the slug the boss art and labels use. */
export function bossSlug(encounterId) {
  return String(encounterId || "").replace(/^ENCOUNTER\./i, "").toLowerCase().replace(/_boss$/, "");
}

/** The map's room kinds, in the names of the game's own map pictures (assets/sts2/map-game). */
const NODE_KIND = Object.freeze({
  monster: "monster",
  elite: "elite",
  rest_site: "rest",
  shop: "shop",
  treasure: "chest",
  unknown: "unknown",
  boss: "boss",
  ancient: "start",
});

/** "EVENT.NEOW" → "neow": the ancient whose node starts the act. */
export function ancientSlug(eventId) {
  return String(eventId || "").replace(/^EVENT\./i, "").toLowerCase();
}

const key = (coord) => `${coord.col},${coord.row}`;

/**
 * The act map, laid out by the game's own coordinates.
 * passed: a room on a row you have already climbed past without entering it.
 * @returns {null | { width: number, height: number, nodes: Array<{ id: string, col: number, row: number, kind: string, visited: boolean, current: boolean, next: boolean, passed: boolean }>, edges: Array<{ from: string, to: string, walked: boolean }> }}
 */
export function mapModel(save) {
  const actIndex = Number.isInteger(save?.current_act_index) ? save.current_act_index : 0;
  const map = save?.acts?.[actIndex]?.saved_map;
  if (!map || !Array.isArray(map.points)) return null;
  const all = [map.start, ...map.points, map.boss].filter((p) => p && p.coord && Number.isFinite(p.coord.col) && Number.isFinite(p.coord.row));
  const visitedList = (Array.isArray(save.visited_map_coords) ? save.visited_map_coords : []).filter((c) => Number.isFinite(c?.col) && Number.isFinite(c?.row));
  const visited = new Set(visitedList.map(key));
  const current = visitedList.length ? key(visitedList[visitedList.length - 1]) : null;
  const byId = new Map(all.map((p) => [key(p.coord), p]));
  // The boss is drawn without children in the save; every top-row room leads to it.
  const topRow = Math.max(...map.points.map((p) => p.coord.row));
  const childrenOf = (p) => {
    if (p.type === "boss") return [];
    if (p.coord.row === topRow && map.boss?.coord) return [map.boss.coord];
    return Array.isArray(p.children) ? p.children : [];
  };
  const nextIds = new Set(current && byId.has(current) ? childrenOf(byId.get(current)).map(key) : []);
  const currentRow = current && byId.has(current) ? byId.get(current).coord.row : -1;
  const walkedPairs = new Set();
  for (let i = 1; i < visitedList.length; i += 1) walkedPairs.add(`${key(visitedList[i - 1])}>${key(visitedList[i])}`);
  const nodes = all.map((p) => {
    const id = key(p.coord);
    return {
      id, col: p.coord.col, row: p.coord.row,
      kind: NODE_KIND[p.type] || "unknown",
      visited: visited.has(id), current: id === current, next: nextIds.has(id),
      passed: !visited.has(id) && p.coord.row <= currentRow,
    };
  });
  const edges = [];
  for (const p of all) {
    for (const child of childrenOf(p)) {
      const to = key(child);
      if (!byId.has(to)) continue;
      edges.push({ from: key(p.coord), to, walked: walkedPairs.has(`${key(p.coord)}>${to}`) });
    }
  }
  return { width: Number(map.width) || 7, height: Math.max(...all.map((p) => p.coord.row)), nodes, edges };
}

/**
 * Which player in a save is this person: the first whose id (`net_id` in a
 * live save) is one of theirs, else the first listed. A co-op id is a
 * 17-digit Steam ID; the extension quotes it so no digit is lost, and
 * sameId still matches one that went through JSON.parse as a number.
 * @param {any} save
 * @param {string[]} ownerIds most trusted first
 */
export function localPlayerIndex(save, ownerIds) {
  const players = Array.isArray(save?.players) ? save.players : [];
  if (players.length <= 1) return 0;
  for (const owner of ownerIds || []) {
    if (!owner) continue;
    const at = players.findIndex((p) => sameId(p?.net_id ?? p?.id, owner));
    if (at >= 0) return at;
  }
  return 0;
}

/**
 * The save with each player's `net_id` also under `id`, the key the run
 * parser reads to find the local player. A new object; the save is untouched.
 * @param {any} save
 */
export function withPlayerIds(save) {
  if (!save || !Array.isArray(save.players)) return save;
  return { ...save, players: save.players.map((p) => (p && typeof p === "object" && p.id == null && p.net_id != null ? { ...p, id: p.net_id } : p)) };
}

const pct = (n, d) => (d > 0 ? Math.round((n / d) * 100) : 0);
const actsReached = (run) => (Array.isArray(run.pathByAct) ? run.pathByAct.filter((a) => a?.nodes?.length).length : 0);

/**
 * Up to three plain sentences about this climber from the player's own
 * finished runs. Each appears only when the numbers behind it are real:
 * enough runs, and something to say.
 * @param {Array<any>} runs finished runs (no sample data)
 * @param {{ character: string, charName: string, act: number, isLadder: (run: any) => boolean, killerName: (id: string) => string }} context act is 1-based
 * @returns {string[]}
 */
export function historyLines(runs, { character, charName: fullName, act, isLadder, killerName }) {
  const charName = shortName(fullName);
  const mine = (runs || []).filter((r) => r && !r.inProgress && r.character === character && isLadder(r));
  if (mine.length < MIN_RUNS_FOR_LINES) return [];
  const lines = [];

  // 1. How often this climber gets past the act you are in.
  if (act < 3) {
    const past = mine.filter((r) => r.won === true || actsReached(r) > act).length;
    lines.push(`You reach Act ${act + 1} in ${pct(past, mine.length)}% of your ${charName} runs.`);
  } else {
    const here = mine.filter((r) => r.won === true || actsReached(r) >= 3);
    if (here.length >= 3) lines.push(`You win ${pct(here.filter((r) => r.won === true).length, here.length)}% of your ${charName} runs that reach Act 3.`);
  }

  // 2. The best this climber has done.
  const wins = mine.filter((r) => r.won === true);
  if (wins.length) {
    const top = wins.reduce((a, b) => ((b.ascension || 0) > (a.ascension || 0) ? b : a));
    const fastest = wins.filter((r) => Number.isFinite(r.playTimeSeconds) && r.playTimeSeconds > 0).sort((a, b) => a.playTimeSeconds - b.playTimeSeconds)[0];
    lines.push(fastest
      ? `Your best ${charName} win is A${top.ascension || 0}; your fastest took ${clock(fastest.playTimeSeconds)}.`
      : `Your best ${charName} win is A${top.ascension || 0}.`);
  } else {
    const far = mine.reduce((a, b) => ((b.floorReached || 0) > (a.floorReached || 0) ? b : a));
    if (far.floorReached) lines.push(`Your furthest ${charName} run reached floor ${far.floorReached}.`);
  }

  // 3. What usually ends this climber's runs in this act.
  const endedHere = mine.filter((r) => r.won !== true && r.wasAbandoned !== true && r.killedBy && actsReached(r) === act);
  const counts = new Map();
  for (const r of endedHere) counts.set(r.killedBy, (counts.get(r.killedBy) || 0) + 1);
  const [topKiller, times] = [...counts.entries()].sort((a, b) => b[1] - a[1])[0] || [];
  if (topKiller && times >= 2) lines.push(`${killerName(topKiller)} has ended ${times} of your ${charName} runs in Act ${act}.`);

  return lines.slice(0, 3);
}

/** "The Fool" → "Fool", for sentences like "your Fool runs". */
export function shortName(name) {
  return String(name || "").replace(/^The\s+/i, "");
}

/** 754 → "12:34", 4000 → "1:06:40". */
export function clock(seconds) {
  const s = Math.max(0, Math.round(Number(seconds) || 0));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = String(s % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${sec}` : `${m}:${sec}`;
}

/** "just now", "40 s ago", "3 min ago", "2 h ago", "3 days ago". */
export function agoText(ms) {
  const s = Math.max(0, Math.round(ms / 1000));
  if (s < 10) return "just now";
  if (s < 60) return `${s} s ago`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m} min ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h} h ago`;
  const d = Math.floor(h / 24);
  return `${d} day${d === 1 ? "" : "s"} ago`;
}

/**
 * Where a finished run ranks among this climber's runs: wins first (higher
 * ascension, then faster), then by floor. Returns e.g. "Your 3rd-best Fool
 * run" or "" when there are too few runs to say.
 */
export function rankText(run, runs, { charName: fullName, isLadder }) {
  const charName = shortName(fullName);
  const mine = (runs || []).filter((r) => r && !r.inProgress && r.character === run.character && isLadder(r));
  if (mine.length < 5) return "";
  const score = (r) => (r.won === true ? 1e9 + (r.ascension || 0) * 1e6 - (r.playTimeSeconds || 0) : (r.floorReached || 0) * 1000 + (r.ascension || 0));
  const better = mine.filter((r) => r.id !== run.id && score(r) > score(run)).length;
  const place = better + 1;
  if (place > 10) return "";
  if (place === 1) return `Your best ${charName} run`;
  const nth = place === 2 ? "2nd" : place === 3 ? "3rd" : `${place}th`;
  return `Your ${nth}-best ${charName} run`;
}
