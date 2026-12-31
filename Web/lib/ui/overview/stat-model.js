// What a stat tile shows ("Build your own stat"): one number over the climbs
// a scope keeps (one climber, a time range, solo or co-op). Every stat says
// in its note what it stands on, and a stat with nothing to stand on shows a
// dash and says what is missing rather than a number that misleads.
//
// Pure: the caller passes `now`, and nothing it is given is changed.
// Drawn by stat-tile.js. Checked by tests/overview/stat-model.test.mjs.

import { bestWinStreak, currentWinStreak } from "../../stat-filters.js?v=30";
import { fixed } from "../html.js?v=1";
import { fightsByRun, historyOf } from "./floor-facts.js?v=5";
import { clock, median, plural } from "./numbers.js?v=5";
import { runTimeMs, scopeRuns, scopeText } from "./scope.js?v=5";

const DAY_MS = 86_400_000;
const WEEK_MS = 7 * DAY_MS;
/** What a tile shows in place of a number it does not have. */
const NO_VALUE = "—";
const NEEDS_SAVES = "Needs runs read from your save folder";
const NO_CLIMBS = "No climbs to count";
const SHORT_DATE = Object.freeze({ month: "short", day: "numeric" });
/** A count is written in full below this, then in thousands ("12.3k"). */
const FULL_COUNT_BELOW = 10_000;

/** What a stat tile can show. Order = the gear's list. */
export const STAT_CHOICES = Object.freeze({
  climbs: "Climbs",
  wins: "Wins",
  winRate: "Win rate",
  streak: "Win streak",
  bestStreak: "Best win streak",
  hours: "Hours played",
  avgClimb: "Typical climb",
  fastestWin: "Fastest win",
  bestWin: "Highest win",
  avgFloor: "Average floor",
  winsMonth: "Wins this month",
  bossesBeaten: "Bosses beaten",
  elitesBeaten: "Elites beaten",
  goldEarned: "Gold earned",
  cardsPicked: "Cards picked",
});

/**
 * @typedef {{ stat?: string, climber?: string, span?: string, party?: string }} StatSettings
 * @typedef {{ tone: string, value: string, unit: string, note: string }} StatFace
 * @typedef {StatFace & { label: string, scope: string }} StatModel
 *   scope: what narrows the number ("Ironclad, last 30 days"), "" when nothing does
 * @typedef {{ runs: ReadonlyArray<any>, all: ReadonlyArray<any>, now: number, h: any }} StatInput
 *   runs: the climbs in scope; all: every climb (the board already holds their fights); h: OverviewHelpers
 */

/** @param {any} run @param {number} now @returns {number} ms since the run ended (or started); Infinity when undated */
function ageMs(run, now) {
  const when = run.endedAt || run.startedAt;
  const t = when ? new Date(when).getTime() : NaN;
  return Number.isFinite(t) ? Math.max(0, now - t) : Infinity;
}

/**
 * A save's run time counts the whole time the climb was open, so a game left
 * paused overnight shows a 20-hour climb (one player's 729 saves: median 35 minutes,
 * 109 over 6 hours). Past this, a run counts as a typical climb.
 */
const IDLE_CAP_SECONDS = 4 * 3600;

/** @param {any} run */
const isTimed = (run) => Number.isFinite(run.playTimeSeconds) && run.playTimeSeconds > 0;

/** Seconds each run was really played: idle-inflated runs count as a typical one. @param {ReadonlyArray<any>} runs */
function playedSeconds(runs) {
  const timed = runs.filter(isTimed);
  const typical = median(timed.filter((r) => r.playTimeSeconds <= IDLE_CAP_SECONDS).map((r) => r.playTimeSeconds)) || 0;
  return (run) => {
    const t = run.playTimeSeconds;
    if (!Number.isFinite(t) || t <= 0) return 0;
    return t > IDLE_CAP_SECONDS ? typical : t;
  };
}

/** "41m", "1h 05m" @param {number} seconds */
function durationText(seconds) {
  if (!Number.isFinite(seconds) || seconds <= 0) return NO_VALUE;
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes}m`;
  return `${Math.floor(minutes / 60)}h ${String(minutes % 60).padStart(2, "0")}m`;
}

/** A pace in minutes and seconds: "1:05" @param {number} seconds */
function clockText(seconds) {
  if (!Number.isFinite(seconds) || seconds <= 0) return NO_VALUE;
  const s = Math.round(seconds);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

/** A count that fits the tile: "9,420", then "12.3k", "735k", "1.2M". @param {number} count @returns {{ value: string, unit: string }} */
function countText(count) {
  if (count < FULL_COUNT_BELOW) return { value: count.toLocaleString("en-US"), unit: "" };
  const thousands = count / 1000;
  if (thousands < 99.95) return { value: fixed(thousands), unit: "k" };
  if (thousands < 999.5) return { value: fixed(thousands, 0), unit: "k" };
  return { value: fixed(thousands / 1000), unit: "M" };
}

/** How many climbs a number stands on: "in 12 climbs", "in 9 of 12 climbs". @param {number} counted @param {number} inScope */
function basisNote(counted, inScope) {
  return counted === inScope ? `in ${plural(inScope, "climb")}` : `in ${counted} of ${plural(inScope, "climb")}`;
}

/** A stat with nothing to stand on: a dash, and what is missing. @param {string} tone @param {ReadonlyArray<any>} runs the climbs in scope @returns {StatFace} */
function missing(tone, runs) {
  return { tone, value: NO_VALUE, unit: "", note: runs.length === 0 ? NO_CLIMBS : NEEDS_SAVES };
}

/**
 * Newest first. stat-filters.js orders a streak by Date objects only; given
 * this order it reads dates kept as text the same way.
 * @param {ReadonlyArray<any>} runs @returns {any[]}
 */
function newestFirst(runs) {
  const timeOf = (run) => {
    const t = runTimeMs(run);
    return Number.isFinite(t) ? t : 0;
  };
  return runs.slice().sort((a, b) => timeOf(b) - timeOf(a));
}

// ---- The six stats the tile always had ---------------------------------------------

/** @param {StatInput} input @returns {StatFace} */
function climbsStat({ runs, now }) {
  const week = runs.filter((r) => ageMs(r, now) < WEEK_MS);
  return { tone: "accent", value: String(runs.length), unit: "", note: `${week.length} this week` };
}

/** @param {StatInput} input @returns {StatFace} */
function hoursStat({ runs, now }) {
  const week = runs.filter((r) => ageMs(r, now) < WEEK_MS);
  const played = playedSeconds(runs);
  const total = runs.reduce((sum, r) => sum + played(r), 0);
  const weekly = week.reduce((sum, r) => sum + played(r), 0);
  const hours = total / 3600;
  return { tone: "info", value: hours >= 10 ? String(Math.round(hours)) : fixed(hours), unit: "h", note: `${fixed(weekly / 3600)}h this week` };
}

/** @param {StatInput} input @returns {StatFace} */
function typicalClimbStat({ runs }) {
  // The median, so a few climbs left open overnight cannot drag it up.
  const timed = runs.filter(isTimed);
  const perFloor = median(
    timed.filter((r) => r.playTimeSeconds <= IDLE_CAP_SECONDS && r.floorReached > 0).map((r) => r.playTimeSeconds / r.floorReached)
  );
  return {
    tone: "violet",
    value: durationText(median(timed.map((r) => r.playTimeSeconds))),
    unit: "",
    note: Number.isFinite(perFloor) ? `${clockText(perFloor)} per floor` : "Needs timed climbs",
  };
}

/** @param {StatInput} input @returns {StatFace} */
function highestWinStat({ runs, h }) {
  const wins = runs.filter((r) => r.won && h.isLadderRun(r) && Number.isFinite(r.ascension));
  const best = wins.reduce((top, r) => (!top || r.ascension > top.ascension ? r : top), null);
  return {
    tone: "gold",
    value: best ? `A${best.ascension}` : NO_VALUE,
    unit: "",
    note: best ? `${h.characterName(best.character || "Unknown")}` : "No victories yet",
  };
}

/** @param {StatInput} input @returns {StatFace} */
function winsMonthStat({ runs, now }) {
  const start = new Date(now);
  start.setDate(1);
  start.setHours(0, 0, 0, 0);
  const month = runs.filter((r) => ageMs(r, now) <= now - start.getTime());
  const wins = month.filter((r) => r.won).length;
  return { tone: "win", value: String(wins), unit: "", note: `of ${plural(month.length, "climb")} this month` };
}

/** @param {StatInput} input @returns {StatFace} */
function averageFloorStat({ runs }) {
  const ended = runs.filter((r) => Number.isFinite(r.floorReached) && r.floorReached > 0);
  const avg = ended.length ? ended.reduce((sum, r) => sum + r.floorReached, 0) / ended.length : NaN;
  const best = ended.reduce((top, r) => Math.max(top, r.floorReached), 0);
  return { tone: "violet", value: Number.isFinite(avg) ? String(Math.round(avg)) : NO_VALUE, unit: "", note: best ? `best ${best}` : "" };
}

// ---- Wins and streaks ----------------------------------------------------------------

/** @param {StatInput} input @returns {StatFace} */
function winsStat({ runs }) {
  const wins = runs.filter((r) => r.won === true).length;
  return { tone: "win", value: String(wins), unit: "", note: `of ${plural(runs.length, "climb")}` };
}

/** @param {StatInput} input @returns {StatFace} */
function winRateStat({ runs }) {
  if (runs.length === 0) return missing("win", runs);
  const wins = runs.filter((r) => r.won === true).length;
  return { tone: "win", value: fixed((wins / runs.length) * 100), unit: "%", note: `${plural(wins, "win")} in ${runs.length}` };
}

/** The streak running now, as the rest of the app counts it (no daily or Custom Runs). @param {StatInput} input @returns {StatFace} */
function streakStat({ runs }) {
  const ordered = newestFirst(runs);
  return { tone: "win", value: String(currentWinStreak(ordered)), unit: "", note: `best ${bestWinStreak(ordered)}` };
}

/** @param {StatInput} input @returns {StatFace} */
function bestStreakStat({ runs }) {
  const ordered = newestFirst(runs);
  return { tone: "gold", value: String(bestWinStreak(ordered)), unit: "", note: `now on ${currentWinStreak(ordered)}` };
}

/** The shortest win that carries a time; the earliest of equals. @param {StatInput} input @returns {StatFace} */
function fastestWinStat({ runs, h }) {
  const timedWins = newestFirst(runs.filter((r) => r.won === true && isTimed(r))).reverse();
  const fastest = timedWins.reduce((top, r) => (!top || r.playTimeSeconds < top.playTimeSeconds ? r : top), null);
  if (!fastest) return { tone: "info", value: NO_VALUE, unit: "", note: "No timed wins yet" };
  const when = runTimeMs(fastest);
  const date = Number.isFinite(when) ? new Date(when).toLocaleDateString("en-US", SHORT_DATE) : "";
  const who = h.characterName(fastest.character || "Unknown");
  return { tone: "info", value: clock(fastest.playTimeSeconds), unit: "", note: [who, date].filter(Boolean).join(", ") };
}

// ---- What the path and the floor-by-floor history hold -----------------------------------

/** Whether a run kept the path it walked, which is all a count of fights needs. @param {any} run */
function hasPath(run) {
  return Array.isArray(run?.pathByAct) && run.pathByAct.some((act) => Array.isArray(act?.nodes) && act.nodes.length > 0);
}

/**
 * Fights of one kind that were won: not the one that ended the climb, and not
 * the one a climb was abandoned in (its last).
 * @param {"boss"|"elite"} type
 * @returns {(input: StatInput) => StatFace}
 */
function beatenStat(type) {
  return ({ runs, all }) => {
    const inScope = new Set(runs);
    // Asked of every climb, so the board's other fight widgets share the answer.
    const rows = fightsByRun(all).filter((row) => inScope.has(row.run) && hasPath(row.run));
    if (rows.length === 0) return missing("win", runs);
    const isBeaten = (run, fights) => (fight, index) =>
      fight.type === type && !fight.isFatal && !(run.wasAbandoned && index === fights.length - 1);
    const beaten = rows.reduce((sum, { run, fights }) => sum + fights.filter(isBeaten(run, fights)).length, 0);
    return { tone: "win", ...countText(beaten), note: basisNote(rows.length, runs.length) };
  };
}

/** Gold per run, kept so a board redrawn does not read every history again. @type {WeakMap<object, number|null>} */
const goldByRun = new WeakMap();

/** @param {any} run @returns {number|null} gold gained on every floor; null when the run kept no history */
function goldOf(run) {
  if (goldByRun.has(run)) return goldByRun.get(run) ?? null;
  const history = historyOf(run);
  const gold = history ? history.floors.reduce((sum, floor) => sum + floor.goldGained, 0) : null;
  goldByRun.set(run, gold);
  return gold;
}

/** @param {StatInput} input @returns {StatFace} */
function goldEarnedStat({ runs }) {
  const sums = runs.map(goldOf).filter((gold) => gold !== null);
  if (sums.length === 0) return missing("gold", runs);
  return { tone: "gold", ...countText(sums.reduce((sum, gold) => sum + gold, 0)), note: basisNote(sums.length, runs.length) };
}

/** Card rewards a card was taken from (a skipped reward is not a pick). @param {StatInput} input @returns {StatFace} */
function cardsPickedStat({ runs }) {
  const withPicks = runs.filter((r) => Array.isArray(r.cardPicks) && r.cardPicks.length > 0);
  if (withPicks.length === 0) return missing("violet", runs);
  const picked = withPicks.reduce((sum, r) => sum + r.cardPicks.filter((pick) => pick?.picked).length, 0);
  return { tone: "violet", ...countText(picked), note: basisNote(withPicks.length, runs.length) };
}

/** @type {Readonly<Record<string, (input: StatInput) => StatFace>>} one per STAT_CHOICES key */
const STATS = Object.freeze({
  climbs: climbsStat,
  wins: winsStat,
  winRate: winRateStat,
  streak: streakStat,
  bestStreak: bestStreakStat,
  hours: hoursStat,
  avgClimb: typicalClimbStat,
  fastestWin: fastestWinStat,
  bestWin: highestWinStat,
  avgFloor: averageFloorStat,
  winsMonth: winsMonthStat,
  bossesBeaten: beatenStat("boss"),
  elitesBeaten: beatenStat("elite"),
  goldEarned: goldEarnedStat,
  cardsPicked: cardsPickedStat,
});

/**
 * One stat over the climbs a scope keeps.
 * @param {any} ctx  OverviewContext
 * @param {StatSettings} settings  the tile's settings; anything left out counts as "all" (and Climbs)
 * @returns {StatModel}
 */
export function statModel(ctx, settings) {
  const { stat, climber = "all", span = "all", party = "all" } = settings || {};
  const scope = { climber, span, party };
  const key = typeof stat === "string" && Object.prototype.hasOwnProperty.call(STATS, stat) ? stat : "climbs";
  const face = STATS[key]({ runs: scopeRuns(ctx.runs, scope, ctx.now), all: ctx.runs, now: ctx.now, h: ctx.h });
  return { label: STAT_CHOICES[key], ...face, scope: scopeText(scope, ctx.h.characterName) };
}
