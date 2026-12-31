// The runs behind one number on the Overview: a bar of "Where climbs end", a
// day of the Climb calendar. The thing on the page carries a short descriptor
// (`data-runs="floor:12:14"`); this finds the runs it stands for. Pure.
// Drawn by runs-peek.js. Checked by tests/overview/runs-behind.test.mjs.

import { dayKey, parseDayKey } from "../../run-dates.js?v=1";
import { runTimeMs, scopeRuns } from "./scope.js?v=5";

const DATE = Object.freeze({ month: "short", day: "numeric", year: "numeric" });
const RESULT_LABELS = Object.freeze({ win: "Victory", loss: "Defeat", abandon: "Abandoned" });

/** "Nov 9, 2026", "" for no date. @param {number} when epoch ms */
function dateText(when) {
  return Number.isFinite(when) ? new Date(when).toLocaleDateString("en-US", DATE) : "";
}

/** Newest first; undated runs last. @param {ReadonlyArray<any>} runs */
function newestFirst(runs) {
  const time = (run) => {
    const t = runTimeMs(run);
    return Number.isFinite(t) ? t : Number.NEGATIVE_INFINITY;
  };
  return runs.slice().sort((a, b) => time(b) - time(a));
}

/** @param {string} from @param {string} to @param {ReadonlyArray<any>} runs */
function behindFloors(from, to, runs) {
  const low = Number(from);
  const high = to === "" ? low : Number(to);
  if (!Number.isInteger(low) || !Number.isInteger(high) || low < 0 || high < low) return null;
  return {
    title: low === high ? `Ended on floor ${low}` : `Ended on floors ${low} to ${high}`,
    runs: newestFirst(runs.filter((run) => run.floorReached >= low && run.floorReached <= high)),
  };
}

/** @param {string} key "2026-11-09" @param {string} party "all", "solo" or "coop" @param {ReadonlyArray<any>} runs */
function behindDay(key, party, runs) {
  const day = parseDayKey(key);
  if (!day) return null;
  const onDay = scopeRuns(runs, { party }, 0).filter((run) => {
    const t = runTimeMs(run);
    return Number.isFinite(t) && dayKey(new Date(t)) === key;
  });
  return { title: dateText(day.getTime()), runs: newestFirst(onDay) };
}

/**
 * @param {unknown} descriptor "floor:<from>:<to>" or "day:<yyyy-mm-dd>:<all|solo|coop>"
 * @param {ReadonlyArray<any>} runs
 * @returns {{ title: string, runs: any[] } | null} null for a descriptor that names nothing
 */
export function runsBehind(descriptor, runs) {
  const [kind, a = "", b = ""] = String(descriptor ?? "").split(":");
  if (kind === "floor") return behindFloors(a, b, runs);
  if (kind === "day") return behindDay(a, b, runs);
  return null;
}

/**
 * One run as a line of a list.
 * @param {any} run
 * @returns {{ id: string, character: string, result: "win"|"loss"|"abandon", resultLabel: string, level: string, floor: number, date: string }}
 */
export function runLine(run) {
  const result = run.won ? "win" : run.wasAbandoned ? "abandon" : "loss";
  return {
    id: String(run.id),
    character: String(run.character || ""),
    result,
    resultLabel: RESULT_LABELS[result],
    level: Number.isFinite(run.ascension) ? `A${run.ascension}` : "",
    floor: Number(run.floorReached) || 0,
    date: dateText(runTimeMs(run)),
  };
}
