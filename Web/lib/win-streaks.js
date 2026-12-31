// win-streaks.js
// =========================================================================
// Best and current win streak for every climber in every mode, counted the
// way the game counts its own: dailies and custom runs are left out, an
// abandoned run ends a streak (lib/stat-filters.js streakRuns). A streak in
// one mode is not broken by a loss in another, nor by another climber's.
//
// Pure: runs in, numbers or HTML out. The Characters tab (both looks) and the
// Overview's "Win streaks" widget draw the same table. Styles: styles.css, "Win
// streaks"; the new look recolors them in styles/src/surfaces/win-streaks.css.
// Checked by Web/scripts/verify-win-streaks.mjs.
// =========================================================================

import { MODE_LABELS, runMode, streakRuns } from "./stat-filters.js?v=30";

const MODE_ORDER = Object.freeze(["standard", "blitz", "dread"]);

/**
 * @typedef {{ best: number, current: number, runs: number }} Streak
 * @typedef {{ character: string, streaks: Record<string, Streak> }} ClimberStreaks
 * @typedef {{ modes: string[], climbers: ClimberStreaks[], anyone: Record<string, Streak>, record: Record<string, number> }} StreakBoard
 *   modes: the ones with runs that count; anyone: every climber's runs as one line;
 *   record: the best streak any single climber has in a mode
 */

/** @param {any} run */
function runTime(run) {
  const when = run.endedAt || run.startedAt;
  const time = when ? new Date(when).getTime() : NaN;
  return Number.isFinite(time) ? time : 0;
}

/** @param {ReadonlyArray<any>} oldestFirst @returns {Streak} */
function streakOf(oldestFirst) {
  let best = 0;
  let current = 0;
  for (const run of oldestFirst) {
    current = run.won === true ? current + 1 : 0;
    best = Math.max(best, current);
  }
  return { best, current, runs: oldestFirst.length };
}

/** @param {ReadonlyArray<any>} oldestFirst @param {ReadonlyArray<string>} modes */
const byMode = (oldestFirst, modes) =>
  Object.fromEntries(modes.map((mode) => [mode, streakOf(oldestFirst.filter((run) => runMode(run) === mode))]));

/**
 * @param {ReadonlyArray<any>} runs
 * @param {ReadonlyArray<string>} [roster] climbers to list first, played or not
 * @returns {StreakBoard}
 */
export function winStreakBoard(runs, roster = []) {
  const oldestFirst = streakRuns(runs).filter((run) => run.character).sort((a, b) => runTime(a) - runTime(b));
  const modes = MODE_ORDER.filter((mode) => oldestFirst.some((run) => runMode(run) === mode));
  const played = [...new Set(oldestFirst.map((run) => String(run.character).toLowerCase()))];
  const climbers = [...new Set([...roster, ...played])].map((character) => ({
    character,
    streaks: byMode(oldestFirst.filter((run) => String(run.character).toLowerCase() === character), modes),
  }));
  const record = Object.fromEntries(modes.map((mode) => [mode, Math.max(0, ...climbers.map((c) => c.streaks[mode].best))]));
  return { modes, climbers, anyone: byMode(oldestFirst, modes), record };
}

/** @param {unknown} text */
const esc = (text) => String(text ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** @param {Streak} streak @param {number} record */
function cell(streak, record) {
  if (streak.runs === 0) return '<td class="is-none"><span aria-hidden="true">–</span><span class="ws-sr">No runs</span></td>';
  const isRecord = streak.best > 1 && streak.best === record;
  const now = streak.current > 0 ? `<span class="ws-now${streak.current === streak.best && streak.best > 1 ? " is-hot" : ""}">${streak.current} now</span>` : "";
  return `<td class="${streak.best === 0 ? "is-zero" : isRecord ? "is-record" : ""}"><span class="ws-cell"><b>${streak.best}</b>${now}</span></td>`;
}

/**
 * The whole board as a table: climbers down, modes across.
 * @param {StreakBoard} board
 * @param {{ name: (character: string) => string, face: (character: string) => string }} look  face: trusted HTML
 * @returns {string} "" when no run counts
 */
export function streakBoardHtml(board, look) {
  if (board.modes.length === 0) return "";
  const row = (head, streaks, record, attrs = "") => `<tr${attrs}><th scope="row">${head}</th>${board.modes.map((mode) => cell(streaks[mode], record[mode])).join("")}</tr>`;
  const rows = board.climbers
    .filter((c) => board.modes.some((mode) => c.streaks[mode].runs > 0))
    .map((c) => row(`<span class="ws-who">${look.face(c.character)}<span>${esc(look.name(c.character))}</span></span>`, c.streaks, board.record, ` data-char="${esc(c.character)}"`));
  const anyone = rows.length > 1 ? row('<span class="ws-who"><span>Any climber</span></span>', board.anyone, {}, ' class="ws-anyone"') : "";
  return `
    <table class="ws-table">
      <caption class="ws-sr">Best win streak for each climber in each mode, and the streak going now</caption>
      <thead><tr><td></td>${board.modes.map((mode) => `<th scope="col">${esc(MODE_LABELS[mode])}</th>`).join("")}</tr></thead>
      <tbody>${rows.join("")}${anyone}</tbody>
    </table>
    <p class="ws-note">Daily and custom runs don't count, as in the game.</p>`;
}
