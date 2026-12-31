// What the Nemesis and Boss record widgets count: per fight, how often it was
// met, how often it ended the climb, and what it cost. Built on the fights
// floor-facts.js reads from every run. Pure; drawn by widgets-foes.js.
// Checked by tests/overview/foes-model.test.mjs.

import { fightsByRun } from "./floor-facts.js?v=5";
import { runTimeMs } from "./scope.js?v=5";
import { wilson } from "./numbers.js?v=5";

/** Rows the Nemesis widget lists. */
export const NEMESIS_ROWS = 5;
/** A fight needs this many meetings before its average HP cost is shown. */
export const HP_MIN_FIGHTS = 5;
/** Runs listed behind one number. */
const RUNS_BEHIND = 5;

/**
 * @typedef {{ fight: string, type: string, act: number, met: number, fatal: number, beaten: number,
 *             damage: number, damageN: number, turns: number, turnsN: number, acts: Map<number, number>,
 *             fatalRuns: any[] }} Tally
 */

/** @param {string} fight @param {string} type @returns {Tally} */
function emptyTally(fight, type) {
  return { fight, type, act: 0, met: 0, fatal: 0, beaten: 0, damage: 0, damageN: 0, turns: 0, turnsN: 0, acts: new Map(), fatalRuns: [] };
}

/**
 * One fight added to a tally (a new tally comes back; the old one is left alone).
 * @param {Tally} tally @param {import("./floor-facts.js").Fight} fight @param {any} run @param {boolean} isLast the run's last fight
 * @returns {Tally}
 */
function withFight(tally, fight, run, isLast) {
  // Quitting in the middle of a fight is neither a win nor a loss against it.
  const quit = isLast && !!run.wasAbandoned;
  const acts = new Map(tally.acts).set(fight.act, (tally.acts.get(fight.act) ?? 0) + 1);
  return {
    ...tally,
    met: tally.met + 1,
    fatal: tally.fatal + (fight.isFatal ? 1 : 0),
    beaten: tally.beaten + (fight.isFatal || quit ? 0 : 1),
    damage: tally.damage + (fight.damage ?? 0),
    damageN: tally.damageN + (fight.damage === null ? 0 : 1),
    turns: tally.turns + (fight.turns ?? 0),
    turnsN: tally.turnsN + (fight.turns === null ? 0 : 1),
    acts,
    fatalRuns: fight.isFatal ? [...tally.fatalRuns, run] : tally.fatalRuns,
  };
}

/** The act a fight is met in most. @param {Map<number, number>} acts */
function usualAct(acts) {
  return [...acts].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0]?.[0] ?? 0;
}

/**
 * Every named fight across the runs.
 * @param {ReadonlyArray<any>} runs
 * @returns {Map<string, Tally>}
 */
export function fightTally(runs) {
  /** @type {Map<string, Tally>} */
  const tallies = new Map();
  for (const { run, fights } of fightsByRun(runs)) {
    fights.forEach((fight, index) => {
      // Only fights the save names win or lose: a run that names its killer
      // alone would add its defeats here and none of its wins.
      if (!fight.fight || !fight.isNamed) return;
      const held = tallies.get(fight.fight) ?? emptyTally(fight.fight, fight.type);
      tallies.set(fight.fight, withFight(held, fight, run, index === fights.length - 1));
    });
  }
  return new Map([...tallies].map(([key, tally]) => [key, { ...tally, act: usualAct(tally.acts) }]));
}

/** Newest first, a few. @param {ReadonlyArray<any>} runs @returns {string[]} run ids */
function newestIds(runs) {
  return runs
    .slice()
    .sort((a, b) => (runTimeMs(b) || 0) - (runTimeMs(a) || 0))
    .slice(0, RUNS_BEHIND)
    .map((run) => String(run.id));
}

/**
 * @typedef {{ fight: string, type: string, act: number, met: number, beaten: number, fatal: number, share: number,
 *             avgDamage: number|null, damageFights: number, runIds: string[] }} NemesisRow
 *   share: of every climb that ended in defeat, the part this fight ended;
 *   met / beaten / act are 0 for a fight no path names (a run that kept only its killer)
 * @typedef {{ view: "kills"|"hp", deaths: number, hasHistory: boolean, rows: NemesisRow[] }} NemesisModel
 */

/** @param {Tally|undefined} tally @returns {number|null} */
function avgDamageOf(tally) {
  return tally && tally.damageN >= HP_MIN_FIGHTS ? tally.damage / tally.damageN : null;
}

/**
 * What ends this player's climbs ("kills"), or what costs them the most HP
 * a fight ("hp").
 * @param {ReadonlyArray<any>} runs @param {string} view
 * @returns {NemesisModel}
 */
export function nemesisModel(runs, view) {
  const tallies = fightTally(runs);
  // Counted from the run itself, so a run that kept no path still counts.
  const killed = runs.filter((run) => !run.won && !run.wasAbandoned && !run.inProgress && run.killedBy);
  /** @type {Map<string, any[]>} */
  const byKiller = new Map();
  for (const run of killed) byKiller.set(run.killedBy, [...(byKiller.get(run.killedBy) ?? []), run]);
  const row = (fight, fatalRuns) => {
    const tally = tallies.get(fight);
    return {
      fight,
      type: tally?.type ?? "",
      act: tally?.act ?? 0,
      met: tally?.met ?? 0,
      beaten: tally?.beaten ?? 0,
      fatal: fatalRuns.length,
      share: killed.length > 0 ? fatalRuns.length / killed.length : 0,
      avgDamage: avgDamageOf(tally),
      damageFights: tally?.damageN ?? 0,
      runIds: newestIds(fatalRuns),
    };
  };
  const hasHistory = fightsByRun(runs).some((entry) => entry.hasHistory);
  if (view === "hp") {
    const rows = [...tallies.keys()]
      .map((fight) => row(fight, byKiller.get(fight) ?? []))
      .filter((r) => r.avgDamage !== null)
      .sort((a, b) => /** @type {number} */ (b.avgDamage) - /** @type {number} */ (a.avgDamage) || b.met - a.met);
    return { view: "hp", deaths: killed.length, hasHistory, rows: rows.slice(0, NEMESIS_ROWS) };
  }
  const rows = [...byKiller].map(([fight, fatalRuns]) => row(fight, fatalRuns)).sort((a, b) => b.fatal - a.fatal || a.fight.localeCompare(b.fight));
  return { view: "kills", deaths: killed.length, hasHistory, rows: rows.slice(0, NEMESIS_ROWS) };
}

/**
 * @typedef {{ fight: string, act: number, met: number, beaten: number, fatal: number, beatRate: number, lo: number,
 *             avgDamage: number|null, avgTurns: number|null, runIds: string[] }} BossRow
 * @typedef {{ kind: "boss"|"elite", met: number, rows: BossRow[] }} BossModel
 */

/**
 * The record against every boss (or elite) this player has met, act by act.
 * @param {ReadonlyArray<any>} runs @param {string} kind
 * @returns {BossModel}
 */
export function bossModel(runs, kind) {
  const type = kind === "elite" ? "elite" : "boss";
  const rows = [...fightTally(runs).values()]
    .filter((tally) => tally.type === type)
    .map((tally) => {
      const decided = tally.beaten + tally.fatal;
      return {
        fight: tally.fight,
        act: tally.act,
        met: tally.met,
        beaten: tally.beaten,
        fatal: tally.fatal,
        beatRate: decided > 0 ? tally.beaten / decided : 0,
        lo: wilson(tally.beaten, decided).lo,
        avgDamage: avgDamageOf(tally),
        avgTurns: tally.turnsN >= HP_MIN_FIGHTS ? tally.turns / tally.turnsN : null,
        runIds: newestIds(tally.fatalRuns),
      };
    })
    .sort((a, b) => a.act - b.act || b.met - a.met || a.fight.localeCompare(b.fight));
  return { kind: type, met: rows.reduce((sum, r) => sum + r.met, 0), rows };
}
