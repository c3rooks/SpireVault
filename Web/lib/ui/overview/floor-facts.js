// The fights a run had: which floor, which act, who stood there, what it
// cost. From the run's path (every run has one) and, where the device kept
// it, the floor-by-floor history (lib/run-log.js) or the Steam copy's line of
// it (lib/run-log-line.js). It never guesses: a number the save did not
// write is null, and a fight is named only when the save names it.
//
// Pure. Reading 800 histories is a few milliseconds of JSON, so the answer
// for one list of runs is kept and every widget on the board shares it.
// Checked by tests/overview/floor-facts.test.mjs.

import { readRunLog } from "../../run-log.js?v=24";
import { historyFromLine } from "../../run-log-line.js?v=7";

/** How the game ends a fight's name: "nibbits_weak", "vantom_boss". */
const FIGHT = /_(normal|elite|boss|weak|strong)$/;
const FIGHT_TYPES = Object.freeze(["combat", "elite", "boss"]);

/**
 * @typedef {{ floor: number, act: number, type: "combat"|"elite"|"boss", fight: string, enemies: string[],
 *             damage: number|null, turns: number|null, hp: number|null, maxHp: number|null, isFatal: boolean, isNamed: boolean }} Fight
 *   fight: the game's name for it without the strength ("nibbits"), "" when nothing names it
 *   isFatal: the run ended here, in defeat
 *   isNamed: the save names this fight whether it was won or lost. False when only the killer names it:
 *            such a run tells of its defeat here and never of a win, so it cannot count toward a record.
 * @typedef {{ run: any, fights: Fight[], hasHistory: boolean }} RunFights
 */

/** @type {WeakMap<object, import("../../run-log.js").RunHistory|null>} */
const histories = new WeakMap();

/**
 * A run's floor-by-floor history, read once: several widgets on one board ask
 * for it, and reading it is parsing a few thousand characters of JSON.
 * @param {any} run @returns {import("../../run-log.js").RunHistory|null}
 */
export function historyOf(run) {
  if (!run || typeof run !== "object") return null;
  if (histories.has(run)) return histories.get(run) ?? null;
  const history = readRunLog(run.log) ?? historyFromLine(run.history);
  histories.set(run, history);
  return history;
}

/** @param {any} run @returns {Array<{ act: number, node: any }>} every room on the path, in order */
function roomsOf(run) {
  const acts = Array.isArray(run?.pathByAct) ? run.pathByAct : [];
  return acts.flatMap((act, index) =>
    (Array.isArray(act?.nodes) ? act.nodes : []).map((node) => ({ act: Number(act.act) || index + 1, node }))
  );
}

/** @param {any} run @returns {number} the highest act its path reached, 0 without a path */
export function lastActOf(run) {
  return roomsOf(run).reduce((top, room) => Math.max(top, room.act), 0);
}

/**
 * Every room a run walked, with what its history says happened there.
 * @param {any} run
 * @returns {Array<{ floor: number, act: number, type: string, log: import("../../run-log.js").FloorLog|undefined }>}
 */
export function roomsWithLogs(run) {
  const floors = historyOf(run)?.floors ?? [];
  return roomsOf(run).map(({ act, node }) => ({ floor: node.floor, act, type: String(node.type || "unknown"), log: floors[node.floor - 1] }));
}

/** The fight a floor names: in its history first, else a boss room's own name. */
function fightNameOf(node, log) {
  const named = (log?.foes ?? []).find((id) => FIGHT.test(id));
  if (named) return named;
  return node.type === "boss" && typeof node.room === "string" && FIGHT.test(node.room) ? node.room : "";
}

/** @param {any} node @param {string} named the fight with its strength suffix, or "" */
function fightTypeOf(node, named) {
  if (FIGHT_TYPES.includes(node.type)) return node.type;
  const suffix = FIGHT.exec(named)?.[1];
  return suffix === "elite" || suffix === "boss" ? suffix : "combat";
}

/**
 * @param {any} run @param {import("../../run-log.js").RunHistory|null} history
 * @returns {Fight[]}
 */
function fightsWith(run, history) {
  const rooms = roomsOf(run);
  if (rooms.length === 0) return [];
  const floors = history?.floors ?? [];
  const lastFloor = rooms[rooms.length - 1].node.floor;
  const killer = run.won || run.wasAbandoned || run.inProgress ? "" : run.killedBy || "";
  return rooms.flatMap(({ act, node }) => {
    const log = floors[node.floor - 1];
    const named = fightNameOf(node, log);
    const isFight = FIGHT_TYPES.includes(node.type) || named !== "" || (log?.enemies.length ?? 0) > 0;
    if (!isFight) return [];
    const isFatal = killer !== "" && node.floor === lastFloor;
    return [{
      floor: node.floor,
      act,
      type: fightTypeOf(node, named),
      fight: named.replace(FIGHT, "") || (isFatal ? killer : ""),
      isNamed: named !== "",
      enemies: log ? [...log.enemies] : [],
      damage: log ? log.damage : null,
      turns: log && log.turns > 0 ? log.turns : null,
      hp: log ? log.hp : null,
      maxHp: log ? log.maxHp : null,
      isFatal,
    }];
  });
}

/**
 * @param {any} run
 * @returns {Fight[]} in floor order; empty for a run without a path
 */
export function fightsOf(run) {
  return fightsWith(run, historyOf(run));
}

/** @type {WeakMap<object, ReadonlyArray<RunFights>>} */
const remembered = new WeakMap();

/**
 * Every run with its fights. The same list of runs gets the same answer back.
 * @param {ReadonlyArray<any>} runs
 * @returns {ReadonlyArray<RunFights>}
 */
export function fightsByRun(runs) {
  const held = remembered.get(runs);
  if (held) return held;
  const rows = Object.freeze(
    runs.map((run) => {
      const history = historyOf(run);
      return { run, fights: fightsWith(run, history), hasHistory: history !== null };
    })
  );
  remembered.set(runs, rows);
  return rows;
}
