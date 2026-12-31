// run-board-model.js
// =========================================================================
// The rows of a run's board: each act by the game's own name for it, and its
// rooms as they were walked. Pictures come in through `roomArt`, so this has
// no DOM and no asset tables. Drawn by lib/run-board.js.
// Checked by Web/scripts/verify-run-highlights.mjs.
// =========================================================================

import { nameFromId } from "./run-page-model.js?v=24";

/** @typedef {"win"|"loss"|"abandon"} Result */
/** @typedef {{ floor: number, src: string, label: string, end: ""|"loss"|"abandon" }} BoardRoom */
/** @typedef {{ act: number, name: string, rooms: BoardRoom[] }} BoardAct */

const ACTS_OF_ONE = Object.freeze(["Exordium", "The City", "The Beyond", "The Ending"]);
/** Slay the Spire 2 has two first acts. A run read before the app kept the
 *  acts' names is told apart by the boss at the end of it, where it got there. */
const FIRST_ACT_BY_BOSS = Object.freeze({
  vantom_boss: "Overgrowth", ceremonial_beast_boss: "Overgrowth", the_kin_boss: "Overgrowth",
  soul_fysh_boss: "Underdocks", lagavulin_matriarch_boss: "Underdocks", waterfall_giant_boss: "Underdocks",
});
const LATER_ACTS = Object.freeze({ 2: "Hive", 3: "Glory" });

/** As the game writes it: 35:19, 1:02:05. @param {number} seconds */
export function gameClock(seconds) {
  const whole = Math.floor(seconds);
  const [h, m, s] = [Math.floor(whole / 3600), Math.floor(whole / 60) % 60, whole % 60];
  const two = (n) => String(n).padStart(2, "0");
  return h > 0 ? `${h}:${two(m)}:${two(s)}` : `${m}:${two(s)}`;
}

/**
 * The line along the top. A run read without its history has no HP and no gold to tell.
 * @param {any} run
 * @param {{ hp: number|null, maxHp: number|null, gold: number } | null} end how the climber stood at the end
 * @returns {import("./run-board.js?v=11").Vital[]}
 */
export function boardVitals(run, end) {
  return [
    ...(end ? [{ kind: "heart", label: "HP", value: `${end.hp}/${end.maxHp}` }, { kind: "gold", label: "Gold", value: String(end.gold) }] : []),
    ...(Number.isFinite(run.floorReached) ? [{ kind: "floor", label: "Floor", value: String(run.floorReached) }] : []),
    ...(run.playTimeSeconds > 0 ? [{ kind: "clock", label: "Time", value: gameClock(run.playTimeSeconds) }] : []),
  ];
}

/** @param {any} act one act of a run's path @param {number} number @param {{ game: 1|2, actNames: string[] }} options */
function actName(act, number, { game, actNames }) {
  if (game === 1) return ACTS_OF_ONE[number - 1] ?? `Act ${number}`;
  if (actNames[number - 1]) return nameFromId(actNames[number - 1]);
  const boss = act.nodes.find((node) => node.type === "boss")?.room ?? "";
  return (number === 1 ? FIRST_ACT_BY_BOSS[boss] : LATER_ACTS[number]) ?? `Act ${number}`;
}

/**
 * @param {unknown} pathByAct run.pathByAct
 * @param {{ game: 1|2, actNames: string[], result: Result, roomArt: (node: any) => { src: string, label: string } }} options
 * @returns {BoardAct[]}
 */
export function boardActs(pathByAct, { game, actNames, result, roomArt }) {
  const walked = (Array.isArray(pathByAct) ? pathByAct : []).filter((act) => Array.isArray(act?.nodes) && act.nodes.length > 0);
  return walked.map((act, i) => {
    const number = Number(act.act) || i + 1;
    return {
      act: number,
      name: actName(act, number, { game, actNames }),
      rooms: act.nodes.map((node, at) => {
        const { src, label } = roomArt(node);
        const isEnd = result !== "win" && i === walked.length - 1 && at === act.nodes.length - 1;
        return { floor: node.floor, src, label, end: isEnd ? result : "" };
      }),
    };
  });
}
