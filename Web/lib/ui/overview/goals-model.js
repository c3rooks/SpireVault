// A goal the player sets for themselves, and how far along they are. Pure:
// the caller passes the roster, the game's top ascension and `now`.
// Drawn by widgets-records.js. Checked by tests/overview/goals-model.test.mjs.

import { bestWinStreak, currentWinStreak } from "../../stat-filters.js?v=30";
import { runTimeMs } from "./scope.js?v=5";
import { plural } from "./numbers.js?v=5";

/** The goals on offer; the order is the gear's list. */
export const GOALS = Object.freeze(["wins", "streak", "ascension", "roster", "rosterAscension", "month"]);
export const GOAL_LABELS = Object.freeze({
  wins: "Win a number of climbs",
  streak: "Win a number in a row",
  ascension: "Win at an ascension",
  roster: "Win with every climber",
  rosterAscension: "Win at an ascension with every climber",
  month: "Win a number this month",
});

/**
 * @typedef {{ now: number, roster: ReadonlyArray<string>, maxAscension: number, isLadderRun: (run: any) => boolean }} GoalFacts
 * @typedef {{ goal: string, text: string, value: number, target: number, share: number, isDone: boolean,
 *             pips: Array<{ key: string, isDone: boolean }>|null, note: string }} GoalModel
 *   share: 0 to 1, how full the bar is; note: where the player stands, in words
 */

/** @param {unknown} raw @param {number} max @returns {number} a whole target of at least 1 */
function targetOf(raw, max) {
  const n = Math.trunc(Number(raw));
  return Number.isFinite(n) && n >= 1 ? Math.min(n, max) : 1;
}

/** @param {any} run @param {GoalFacts} facts @returns {number} the level of a ladder win, -1 for anything else */
function wonLevel(run, facts) {
  return run.won === true && facts.isLadderRun(run) && Number.isFinite(run.ascension) ? Number(run.ascension) : -1;
}

/** One pip per climber on the roster. @param {ReadonlyArray<any>} runs @param {GoalFacts} facts @param {(run: any) => boolean} counts */
function rosterPips(runs, facts, counts) {
  return facts.roster.map((key) => ({ key, isDone: runs.some((run) => run.character === key && counts(run)) }));
}

/** @param {ReadonlyArray<any>} runs @param {number} now @returns {number} wins in the calendar month of `now` */
function winsThisMonth(runs, now) {
  const today = new Date(now);
  return runs.filter((run) => {
    const t = runTimeMs(run);
    if (run.won !== true || !Number.isFinite(t)) return false;
    const when = new Date(t);
    return when.getFullYear() === today.getFullYear() && when.getMonth() === today.getMonth();
  }).length;
}

/**
 * What each goal measures. Each returns the words, the number reached, the
 * number to reach, and (for a roster goal) who has done their part.
 * @type {Readonly<Record<string, (runs: ReadonlyArray<any>, raw: unknown, facts: GoalFacts) => { text: string, value: number, target: number, pips?: Array<{ key: string, isDone: boolean }>, note?: string }>>}
 */
const MEASURES = Object.freeze({
  wins: (runs, raw) => {
    const target = targetOf(raw, 100_000);
    const value = runs.filter((run) => run.won === true).length;
    return { text: `Win ${plural(target, "climb")}`, value, target, note: `${plural(value, "win")} so far.` };
  },
  streak: (runs, raw) => {
    const target = targetOf(raw, 1000);
    const current = currentWinStreak(runs);
    const value = bestWinStreak(runs);
    return { text: `Win ${target} in a row`, value, target, note: `Your best streak is ${value}. You are on ${current} now.` };
  },
  ascension: (runs, raw, facts) => {
    const target = targetOf(raw, facts.maxAscension);
    const top = Math.max(-1, ...runs.map((run) => wonLevel(run, facts)));
    return { text: `Win at Ascension ${target}`, value: Math.max(0, top), target, note: top >= 0 ? `Your highest win is Ascension ${top}.` : "No win on the ladder yet." };
  },
  roster: (runs, _raw, facts) => {
    const pips = rosterPips(runs, facts, (run) => run.won === true);
    return { text: "Win with every climber", value: pips.filter((pip) => pip.isDone).length, target: pips.length, pips };
  },
  rosterAscension: (runs, raw, facts) => {
    const level = targetOf(raw, facts.maxAscension);
    const pips = rosterPips(runs, facts, (run) => wonLevel(run, facts) >= level);
    return { text: `Win at Ascension ${level} with every climber`, value: pips.filter((pip) => pip.isDone).length, target: pips.length, pips };
  },
  month: (runs, raw, facts) => {
    const target = targetOf(raw, 1000);
    const value = winsThisMonth(runs, facts.now);
    return { text: `Win ${plural(target, "climb")} this month`, value, target, note: `${plural(value, "win")} this month.` };
  },
});

/**
 * @param {ReadonlyArray<any>} runs
 * @param {{ goal?: string, target?: unknown }} settings  the widget's own
 * @param {GoalFacts} facts
 * @returns {GoalModel}
 */
export function goalModel(runs, settings, facts) {
  const goal = GOALS.includes(/** @type {string} */ (settings.goal)) ? /** @type {string} */ (settings.goal) : "wins";
  const { text, value, target, pips = null, note = "" } = MEASURES[goal](runs, settings.target, facts);
  const safeTarget = Math.max(1, target);
  return { goal, text, value, target: safeTarget, share: Math.min(1, value / safeTarget), isDone: value >= safeTarget, pips, note };
}
