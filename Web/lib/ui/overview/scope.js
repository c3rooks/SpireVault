// Which runs a widget counts when it is scoped: one climber, solo or co-op,
// or a time range. Pure: the caller passes `now`, and the list it gives is
// never changed. Used by the stat tile ("Build your own stat") and by the
// widgets that carry a climber chip.
// Checked by tests/overview/scope.test.mjs.

import { filterRuns } from "../../stat-filters.js?v=30";

const DAY_MS = 86_400_000;
const LAST_CLIMBS = 50;

/** The time ranges a widget can be scoped to; the order is the gear's list. */
export const SPANS = Object.freeze(["all", "30d", "90d", "year", "last50"]);
export const SPAN_LABELS = Object.freeze({
  all: "All time",
  "30d": "Last 30 days",
  "90d": "Last 90 days",
  year: "This year",
  last50: `Last ${LAST_CLIMBS} climbs`,
});
export const PARTIES = Object.freeze(["all", "solo", "coop"]);
export const PARTY_LABELS = Object.freeze({ all: "Solo and co-op", solo: "Solo", coop: "Co-op" });

/**
 * @typedef {{ climber?: string, span?: string, party?: string }} Scope
 */

/** @param {any} run @returns {number} when the run ended (or started), NaN when it carries no date */
export function runTimeMs(run) {
  const when = run?.endedAt || run?.startedAt;
  if (!when) return Number.NaN;
  return when instanceof Date ? when.getTime() : new Date(when).getTime();
}

/** @param {string} span @param {number} now @returns {((t: number) => boolean)|null} null when the range is not a date test */
function dateTest(span, now) {
  if (span === "30d") return (t) => now - t < 30 * DAY_MS;
  if (span === "90d") return (t) => now - t < 90 * DAY_MS;
  if (span === "year") {
    const year = new Date(now).getFullYear();
    return (t) => new Date(t).getFullYear() === year;
  }
  return null;
}

/**
 * The runs inside a scope, in the order they were given.
 * @template R
 * @param {ReadonlyArray<R>} runs @param {Scope} scope @param {number} now  epoch ms
 * @returns {R[]}
 */
export function scopeRuns(runs, scope, now) {
  const { climber = "all", span = "all", party = "all" } = scope || {};
  const kept = filterRuns(/** @type {any} */ (runs), { character: climber, party });
  const inRange = dateTest(span, now);
  if (inRange) return kept.filter((run) => inRange(runTimeMs(run)));
  if (span !== "last50") return kept;
  const newest = new Set(
    kept
      .map((run) => ({ run, t: runTimeMs(run) }))
      .filter((entry) => Number.isFinite(entry.t))
      .sort((a, b) => b.t - a.t)
      .slice(0, LAST_CLIMBS)
      .map((entry) => entry.run)
  );
  return kept.filter((run) => newest.has(run));
}

/**
 * What a scope narrows, in words: "Ironclad, last 30 days"; "" when it
 * narrows nothing.
 * @param {Scope} scope @param {(key: string) => string} climberName
 * @returns {string}
 */
export function scopeText(scope, climberName) {
  const { climber = "all", span = "all", party = "all" } = scope || {};
  const parts = [
    climber !== "all" ? climberName(climber) : "",
    party === "solo" || party === "coop" ? PARTY_LABELS[party] : "",
    span !== "all" && SPAN_LABELS[span] ? SPAN_LABELS[span] : "",
  ].filter(Boolean);
  return parts.map((part, index) => (index === 0 ? part : part.charAt(0).toLowerCase() + part.slice(1))).join(", ");
}
