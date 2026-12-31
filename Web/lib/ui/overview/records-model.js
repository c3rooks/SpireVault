// The Trophy shelf's records: the best this player has done, each with the run
// it happened in so the shelf can open it. Pure; drawn by widgets-records.js.
// A tie goes to the earliest run: the record belongs to the day it was set.
// Checked by tests/overview/records-model.test.mjs.

import { streakRuns } from "../../stat-filters.js?v=30";
import { historyOf } from "./floor-facts.js?v=5";
import { runTimeMs } from "./scope.js?v=5";
import { clock } from "./numbers.js?v=5";

/** A streak shorter than this is not worth a plaque. */
const STREAK_FROM = 2;

/**
 * @typedef {{ kind: string, title: string, value: string, unit: string, detail: string,
 *             runId: string, character: string, when: number }} RecordRow
 *   when: epoch ms of the run, NaN when it carries no date
 * @typedef {{ isLadderRun: (run: any) => boolean }} RecordHelpers
 */

/** @param {any} run @returns {number} sortable time; undated runs last */
const timeOf = (run) => {
  const t = runTimeMs(run);
  return Number.isFinite(t) ? t : Number.POSITIVE_INFINITY;
};

/**
 * The run with the best score; the earliest of equals.
 * @param {ReadonlyArray<any>} runs @param {(run: any) => number} score higher is better; NaN leaves a run out
 * @returns {any|null}
 */
function bestBy(runs, score) {
  return runs.reduce((best, run) => {
    const s = score(run);
    if (!Number.isFinite(s)) return best;
    if (!best) return run;
    const top = score(best);
    return s > top || (s === top && timeOf(run) < timeOf(best)) ? run : best;
  }, null);
}

/** @param {string} kind @param {string} title @param {any} run @param {string} value @param {string} unit @param {string} detail @returns {RecordRow} */
function plaque(kind, title, run, value, unit, detail) {
  return { kind, title, value, unit, detail, runId: String(run.id), character: String(run.character || ""), when: runTimeMs(run) };
}

/** @param {ReadonlyArray<any>} wins */
function fastestWin(wins) {
  const run = bestBy(wins, (r) => (r.playTimeSeconds > 0 ? -r.playTimeSeconds : Number.NaN));
  return run ? plaque("fastest", "Fastest win", run, clock(run.playTimeSeconds), "", `${run.floorReached || "?"} floors`) : null;
}

/** @param {ReadonlyArray<any>} wins @param {RecordHelpers} h */
function highestAscension(wins, h) {
  const run = bestBy(wins.filter(h.isLadderRun), (r) => (Number.isFinite(r.ascension) ? Number(r.ascension) : Number.NaN));
  return run ? plaque("ascension", "Highest ascension", run, `A${run.ascension}`, "", "First win at this level") : null;
}

/** The longest run of wins, and the win that set it. @param {ReadonlyArray<any>} runs */
function longestStreak(runs) {
  const oldestFirst = streakRuns(runs).sort((a, b) => timeOf(a) - timeOf(b));
  let best = 0;
  let count = 0;
  let capper = null;
  for (const run of oldestFirst) {
    count = run.won === true ? count + 1 : 0;
    if (count > best) {
      best = count;
      capper = run;
    }
  }
  return capper && best >= STREAK_FROM ? plaque("streak", "Longest win streak", capper, String(best), "wins", "The win that set it") : null;
}

/**
 * The HP a run ended with. A run read from the save file carries it; one
 * that came from the Steam copy does not, but its floor history ends on it.
 * @param {any} run @returns {{ hp: number, maxHp: number|null }|null}
 */
function finalHp(run) {
  if (Number.isFinite(run.currentHp)) return { hp: run.currentHp, maxHp: Number.isFinite(run.maxHp) ? run.maxHp : null };
  const floors = historyOf(run)?.floors ?? [];
  const last = floors.filter((floor) => floor.hp !== null).pop();
  return last ? { hp: /** @type {number} */ (last.hp), maxHp: last.maxHp } : null;
}

/** @param {ReadonlyArray<any>} wins */
function closestCall(wins) {
  const left = (run) => finalHp(run)?.hp ?? Number.NaN;
  const run = bestBy(wins, (r) => (left(r) > 0 ? -left(r) : Number.NaN));
  if (!run) return null;
  const { hp, maxHp } = /** @type {{ hp: number, maxHp: number|null }} */ (finalHp(run));
  return plaque("closest", "Closest call", run, String(hp), "HP", maxHp !== null ? `left of ${maxHp}` : "left at the end");
}

/** @param {any} run @returns {number} cards in the deck it ended with, NaN when unknown */
const deckSize = (run) => (Array.isArray(run.deckAtEnd) && run.deckAtEnd.length > 0 ? run.deckAtEnd.length : Number.NaN);

/** @param {ReadonlyArray<any>} wins */
function leanestDeck(wins) {
  const run = bestBy(wins, (r) => -deckSize(r));
  return run ? plaque("lean", "Leanest winning deck", run, String(run.deckAtEnd.length), "cards", "Smallest deck you won with") : null;
}

/** @param {ReadonlyArray<any>} wins */
function biggestDeck(wins) {
  const run = bestBy(wins, deckSize);
  return run ? plaque("big", "Biggest winning deck", run, String(run.deckAtEnd.length), "cards", "Largest deck you won with") : null;
}

/** @param {ReadonlyArray<any>} runs */
function mostRelics(runs) {
  const run = bestBy(runs, (r) => (Array.isArray(r.relics) && r.relics.length > 0 ? r.relics.length : Number.NaN));
  return run ? plaque("relics", "Most relics", run, String(run.relics.length), "relics", run.won ? "In a win" : "In one climb") : null;
}

/**
 * Every record these runs hold, in shelf order. A record with nothing to
 * show (no wins yet, no times) is left off.
 * @param {ReadonlyArray<any>} runs @param {RecordHelpers} helpers
 * @returns {RecordRow[]}
 */
export function recordsModel(runs, helpers) {
  const wins = runs.filter((run) => run.won === true);
  const leanest = leanestDeck(wins);
  const biggest = biggestDeck(wins);
  return [
    fastestWin(wins),
    highestAscension(wins, helpers),
    longestStreak(runs),
    closestCall(wins),
    leanest,
    // One win is both its leanest and its biggest deck: say it once.
    biggest && leanest && biggest.runId === leanest.runId ? null : biggest,
    mostRelics(runs),
  ].filter((row) => row !== null);
}
