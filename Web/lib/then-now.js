// then-now.js
// =========================================================================
// One climber in both games, for the Overview's "Then and now". Daily, custom
// and beta-mode runs are climbs, but only standard runs set a highest win or
// a fastest one. Pure: no DOM.
// =========================================================================

import { countsTowardStreak } from "./stat-filters.js?v=20";

/**
 * @typedef {Object} ClimberRecord
 * @property {number} climbs
 * @property {number} wins
 * @property {number} winratePct
 * @property {number | null} highestWin       ascension of the best standard win
 * @property {number | null} fastestSeconds   of the fastest standard win
 */

/** @param {any} run @param {string} climber */
const isBy = (run, climber) => String(run?.character ?? "").toLowerCase() === climber;

/** @param {ReadonlyArray<any>} runs @param {string} climber @returns {ClimberRecord} */
export function climberRecord(runs, climber) {
  const own = runs.filter((run) => isBy(run, climber) && !run.inProgress);
  const wins = own.filter((run) => run.won === true);
  const standard = wins.filter(countsTowardStreak);
  const best = (values, pick) => (values.length > 0 ? pick(...values) : null);
  return {
    climbs: own.length,
    wins: wins.length,
    winratePct: own.length > 0 ? (wins.length / own.length) * 100 : 0,
    highestWin: best(standard.map((run) => Number(run.ascension)).filter(Number.isFinite), Math.max),
    fastestSeconds: best(standard.map((run) => Number(run.playTimeSeconds)).filter((seconds) => seconds > 0), Math.min),
  };
}

/**
 * Whom to compare: the wanted climber when both games have them and they were
 * played in either, else the shared climber with the most climbs.
 * @param {ReadonlyArray<any>} then @param {ReadonlyArray<any>} now
 * @param {ReadonlyArray<string>} shared climbers in both games @param {string} wanted
 * @returns {string | null}
 */
export function climberToCompare(then, now, shared, wanted) {
  const climbs = (key) => then.filter((run) => isBy(run, key)).length + now.filter((run) => isBy(run, key)).length;
  if (shared.includes(wanted) && climbs(wanted) > 0) return wanted;
  const most = [...shared].sort((a, b) => climbs(b) - climbs(a))[0];
  return most && climbs(most) > 0 ? most : null;
}

/** 1483 -> "24:43", 3723 -> "1:02:03" @param {number | null} seconds */
export function clock(seconds) {
  if (seconds === null) return "—";
  const whole = Math.round(seconds);
  const two = (value) => String(value).padStart(2, "0");
  const hours = Math.floor(whole / 3600);
  const minutes = Math.floor((whole % 3600) / 60);
  return hours > 0 ? `${hours}:${two(minutes)}:${two(whole % 60)}` : `${minutes}:${two(whole % 60)}`;
}
