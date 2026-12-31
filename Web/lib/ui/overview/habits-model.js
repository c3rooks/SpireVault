// How this player builds a deck: the cards they reach for, the shape of the
// decks they win with, how often they skip a reward, and what they do at a
// campfire. Card choices are counted from the rewards after fights (not shops
// or events, where gold and odd offers change the choice). These say what
// the player did, not what makes a climb win. Pure; drawn by widgets-habits.js.
// Checked by tests/overview/habits-model.test.mjs.

import { historyOf, lastActOf, roomsWithLogs } from "./floor-facts.js?v=5";
import { median, wilson } from "./numbers.js?v=5";

/** Card rewards after a fight: three cards, take one or skip. */
const REWARD_SOURCES = Object.freeze(["combat", "elite", "boss"]);
/** A card must be offered this often before its pick rate means anything. */
export const SIGNATURE_MIN_OFFERS = 4;
/** And taken at least this often. */
export const SIGNATURE_MIN_PICKS = 2;
export const SIGNATURE_ROWS = 6;

/** An upgraded offer ("bash+1") is the same card. @param {unknown} id */
const plain = (id) => String(id).split("+")[0];

/** @param {any} run @returns {any[]} its card rewards after fights */
export function rewardsOf(run) {
  return (Array.isArray(run?.cardPicks) ? run.cardPicks : []).filter(
    (pick) => REWARD_SOURCES.includes(pick?.source) && Array.isArray(pick.offered) && pick.offered.length > 0
  );
}

/**
 * Climbers with card rewards on record, the most played first.
 * @param {ReadonlyArray<any>} runs
 * @returns {Array<{ key: string, runs: number }>}
 */
export function climbersWithRewards(runs) {
  /** @type {Map<string, number>} */
  const counts = new Map();
  for (const run of runs) {
    if (!run.character || rewardsOf(run).length === 0) continue;
    counts.set(run.character, (counts.get(run.character) ?? 0) + 1);
  }
  return [...counts].map(([key, n]) => ({ key, runs: n })).sort((a, b) => b.runs - a.runs || a.key.localeCompare(b.key));
}

/**
 * @typedef {{ id: string, offered: number, picked: number, rate: number, lo: number, runs: number, wins: number }} SignatureRow
 *   runs / wins: climbs where the card was taken at least once, and how many of those were won
 * @typedef {{ climber: string, climbers: Array<{ key: string, runs: number }>, offers: number, rows: SignatureRow[] }} SignatureModel
 *   climber: the one on show, "" when no climber has rewards on record
 */

/** @param {ReadonlyArray<any>} runs one climber's @returns {Map<string, { offered: number, picked: number, runs: number, wins: number }>} */
function cardCounts(runs) {
  /** @type {Map<string, { offered: number, picked: number, runs: number, wins: number }>} */
  const counts = new Map();
  const bump = (id, change) => counts.set(id, change(counts.get(id) ?? { offered: 0, picked: 0, runs: 0, wins: 0 }));
  for (const run of runs) {
    const taken = new Set();
    for (const reward of rewardsOf(run)) {
      for (const id of new Set(reward.offered.map(plain))) bump(id, (c) => ({ ...c, offered: c.offered + 1 }));
      if (!reward.picked) continue;
      const id = plain(reward.picked);
      bump(id, (c) => ({ ...c, picked: c.picked + 1 }));
      taken.add(id);
    }
    for (const id of taken) bump(id, (c) => ({ ...c, runs: c.runs + 1, wins: c.wins + (run.won ? 1 : 0) }));
  }
  return counts;
}

/**
 * The cards one climber takes most when they are on offer.
 * @param {ReadonlyArray<any>} runs @param {string} climber a climber's key, or "auto" for the most played
 * @returns {SignatureModel}
 */
export function signatureModel(runs, climber) {
  const climbers = climbersWithRewards(runs);
  const shown = climbers.some((c) => c.key === climber) ? climber : climbers[0]?.key ?? "";
  const own = runs.filter((run) => run.character === shown);
  const rows = [...cardCounts(own)]
    .filter(([, c]) => c.offered >= SIGNATURE_MIN_OFFERS && c.picked >= SIGNATURE_MIN_PICKS)
    .map(([id, c]) => ({ id, ...c, rate: c.picked / c.offered, lo: wilson(c.picked, c.offered).lo }))
    // Chosen by the low end of the range, so a lucky few offers cannot take a
    // seat; shown by the rate itself, so the numbers on screen run in order.
    .sort((a, b) => b.lo - a.lo || b.picked - a.picked || a.id.localeCompare(b.id))
    .slice(0, SIGNATURE_ROWS)
    .sort((a, b) => b.rate - a.rate || b.picked - a.picked || a.id.localeCompare(b.id));
  return { climber: shown, climbers, offers: own.reduce((sum, run) => sum + rewardsOf(run).length, 0), rows };
}

// ---- Winning decks --------------------------------------------------------------------

/** Wins needed before the shape of a winning deck means anything. */
export const DECK_MIN_WINS = 5;
/** Most bars the size histogram draws, unless the caller asks for fewer. */
export const DECK_BINS = 12;

/** @param {any} run @returns {number} cards in the deck it ended with, 0 when unknown */
const deckSize = (run) => (Array.isArray(run?.deckAtEnd) ? run.deckAtEnd.length : 0);

/** Sizes into at most `most` equal ranges. @param {ReadonlyArray<number>} sizes @param {number} most */
function sizeBins(sizes, most) {
  if (sizes.length === 0) return [];
  const low = Math.min(...sizes);
  const width = Math.max(1, Math.ceil((Math.max(...sizes) - low + 1) / Math.max(1, most)));
  const count = Math.ceil((Math.max(...sizes) - low + 1) / width);
  return Array.from({ length: count }, (_, i) => {
    const from = low + i * width;
    const to = from + width - 1;
    return { from, to, count: sizes.filter((size) => size >= from && size <= to).length };
  });
}

/**
 * @typedef {{ climber: string, climbers: Array<{ key: string, runs: number }>, wins: number,
 *             bins: Array<{ from: number, to: number, count: number }>, median: number,
 *             upgradedShare: number, removed: number|null, deepLosses: { runs: number, median: number }|null }} DeckModel
 *   climber: "all" or one climber's key; removed: cards removed per win, null when no win kept its history;
 *   deepLosses: defeats that reached the last act, to set a winning deck against
 */

/**
 * The shape of the decks this player wins with.
 * @param {ReadonlyArray<any>} runs @param {string} climber "all" or a climber's key
 * @param {number} [mostBins] the most bars to draw: fewer where each bar must be wide enough to press
 * @returns {DeckModel}
 */
export function deckModel(runs, climber, mostBins = DECK_BINS) {
  const withDecks = runs.filter((run) => deckSize(run) > 0);
  /** @type {Map<string, number>} */
  const winCounts = new Map();
  for (const run of withDecks) if (run.won && run.character) winCounts.set(run.character, (winCounts.get(run.character) ?? 0) + 1);
  const climbers = [...winCounts].map(([key, n]) => ({ key, runs: n })).sort((a, b) => b.runs - a.runs || a.key.localeCompare(b.key));
  const shown = climbers.some((c) => c.key === climber) ? climber : "all";
  const own = shown === "all" ? withDecks : withDecks.filter((run) => run.character === shown);
  const wins = own.filter((run) => run.won === true);
  const sizes = wins.map(deckSize);
  const lastAct = Math.max(0, ...wins.map(lastActOf));
  const deep = own.filter((run) => !run.won && !run.wasAbandoned && lastAct > 0 && lastActOf(run) >= lastAct);
  const removals = wins.map((run) => historyOf(run)).filter(Boolean).map((history) => history.lost.filter((card) => card.how === "removed").length);
  const upgraded = wins.reduce((sum, run) => sum + run.deckAtEnd.filter((id) => String(id).includes("+")).length, 0);
  return {
    climber: shown,
    climbers,
    wins: wins.length,
    bins: sizeBins(sizes, mostBins),
    median: median(sizes),
    upgradedShare: sizes.length > 0 ? upgraded / sizes.reduce((sum, size) => sum + size, 0) : 0,
    removed: removals.length > 0 ? removals.reduce((sum, n) => sum + n, 0) / removals.length : null,
    deepLosses: deep.length >= DECK_MIN_WINS ? { runs: deep.length, median: median(deep.map(deckSize)) } : null,
  };
}

// ---- Card skips -----------------------------------------------------------------------

/** A climb needs this many rewards before its skip share says anything. */
export const SKIP_MIN_REWARDS = 5;
/** And this many such climbs before they are split in three. */
export const SKIP_MIN_RUNS = 15;

/**
 * @typedef {{ runs: number, wins: number, rate: number, from: number, to: number }} SkipBand
 *   from / to: the lowest and highest skip share among the band's climbs, 0 to 1
 * @typedef {{ rewards: number, skipped: number, share: number, runs: number, bands: SkipBand[] }} SkipModel
 *   bands: the climbs in thirds, fewest skips first; empty until there are enough climbs
 */

/**
 * Steady climbs in three groups by skip share, fewest skips first. Climbs
 * with the same share always land in the same group, so a group never owes
 * its win rate to the order the runs came in. Empty when there are too few
 * climbs, or when they do not differ enough to make a low and a high group.
 * @template {{ share: number }} R
 * @param {ReadonlyArray<R>} steady sorted by share, lowest first
 * @returns {R[][]}
 */
function skipThirds(steady) {
  if (steady.length < SKIP_MIN_RUNS) return [];
  const third = Math.floor(steady.length / 3);
  const lowCut = steady[third].share;
  const highCut = steady[steady.length - third - 1].share;
  const low = steady.filter((row) => row.share < lowCut);
  const high = steady.filter((row) => row.share > highCut);
  const middle = steady.filter((row) => row.share >= lowCut && row.share <= highCut);
  return low.length > 0 && high.length > 0 && middle.length > 0 ? [low, middle, high] : [];
}

/**
 * How often this player passes on a card reward, and how the climbs went.
 * @param {ReadonlyArray<any>} runs
 * @returns {SkipModel}
 */
export function skipModel(runs) {
  const rows = runs
    .map((run) => {
      const rewards = rewardsOf(run);
      return { won: run.won === true, rewards: rewards.length, skipped: rewards.filter((reward) => !reward.picked).length };
    })
    .filter((row) => row.rewards > 0);
  const rewards = rows.reduce((sum, row) => sum + row.rewards, 0);
  const skipped = rows.reduce((sum, row) => sum + row.skipped, 0);
  const steady = rows
    .filter((row) => row.rewards >= SKIP_MIN_REWARDS)
    .map((row) => ({ ...row, share: row.skipped / row.rewards }))
    .sort((a, b) => a.share - b.share);
  const bands = skipThirds(steady).map((band) => {
    const wins = band.filter((row) => row.won).length;
    return { runs: band.length, wins, rate: wins / band.length, from: band[0].share, to: band[band.length - 1].share };
  });
  return { rewards, skipped, share: rewards > 0 ? skipped / rewards : 0, runs: steady.length, bands };
}

// ---- Campfires --------------------------------------------------------------------------

/** What a campfire choice counts as. Anything else (digging, lifting, cooking) is "other". */
const REST_KINDS = Object.freeze({ heal: "rest", smith: "smith" });
/** A climb needs this many campfire choices before it has a habit. */
const HABIT_MIN_FIRES = 2;

/**
 * @typedef {{ act: number, rest: number, smith: number, other: number }} ActFires
 * @typedef {{ key: "rest"|"smith", runs: number, wins: number, rate: number }} FireHabit
 * @typedef {{ fires: number, rest: number, smith: number, other: number, acts: ActFires[], habits: FireHabit[] }} CampfireModel
 *   habits: climbs that mostly rested against climbs that mostly upgraded
 */

/** @param {any} run @returns {Array<{ act: number, kind: "rest"|"smith"|"other" }>} every choice at every campfire */
function firesOf(run) {
  return roomsWithLogs(run).flatMap((room) => (room.log?.rest ?? []).map((id) => ({ act: room.act, kind: REST_KINDS[id] ?? "other" })));
}

/**
 * What this player does at campfires, act by act.
 * @param {ReadonlyArray<any>} runs
 * @returns {CampfireModel}
 */
export function campfireModel(runs) {
  const perRun = runs.map((run) => ({ won: run.won === true, fires: firesOf(run) }));
  const all = perRun.flatMap((row) => row.fires);
  const count = (list, kind) => list.filter((fire) => fire.kind === kind).length;
  const acts = [...new Set(all.map((fire) => fire.act))].sort((a, b) => a - b).map((act) => {
    const here = all.filter((fire) => fire.act === act);
    return { act, rest: count(here, "rest"), smith: count(here, "smith"), other: count(here, "other") };
  });
  const habitOf = (row) => (count(row.fires, "smith") > count(row.fires, "rest") ? "smith" : "rest");
  const steady = perRun.filter((row) => count(row.fires, "rest") + count(row.fires, "smith") >= HABIT_MIN_FIRES);
  const habits = /** @type {Array<"rest"|"smith">} */ (["rest", "smith"]).map((key) => {
    const group = steady.filter((row) => habitOf(row) === key);
    const wins = group.filter((row) => row.won).length;
    return { key, runs: group.length, wins, rate: group.length > 0 ? wins / group.length : 0 };
  });
  return { fires: all.length, rest: count(all, "rest"), smith: count(all, "smith"), other: count(all, "other"), acts, habits };
}
