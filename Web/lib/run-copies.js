// run-copies.js
// =========================================================================
// Joining several copies of a player's runs into one list: what a file
// brought and what the page had, or what was saved signed out and signed in.
//
// Pure and import-free: Web/scripts/verify-game-shelves.mjs loads it.
// =========================================================================

/** @typedef {{ id?: string, log?: string }} RunCopy */

/**
 * Every run once. Of two copies the one from the earlier list stays, unless
 * only the other knows the run's history (`log`, lib/run-log.js): a copy that
 * knows less never replaces one that knows more.
 * @template {RunCopy} R
 * @param {(R[] | null | undefined)[]} lists most trusted first
 * @returns {R[]}
 */
export function joinRuns(lists) {
  /** @type {Map<string, R>} */
  const byId = new Map();
  for (const run of lists.flatMap((list) => list ?? [])) {
    if (!run?.id) continue;
    const kept = byId.get(run.id);
    if (!kept || (!kept.log && run.log)) byId.set(run.id, run);
  }
  return [...byId.values()];
}
