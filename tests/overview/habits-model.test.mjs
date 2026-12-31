// Unit tests for Web/lib/ui/overview/habits-model.js: deck-building habits.
// Run: node --test tests/overview/*.test.mjs
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import {
  DECK_MIN_WINS,
  SIGNATURE_MIN_OFFERS,
  SIGNATURE_ROWS,
  SKIP_MIN_REWARDS,
  SKIP_MIN_RUNS,
  campfireModel,
  climbersWithRewards,
  deckModel,
  rewardsOf,
  signatureModel,
  skipModel,
} from "../../Web/lib/ui/overview/habits-model.js";

let serial = 0;

/** @param {string} character @param {Array<[string[], string|null, string?]>} picks offered, picked, source @param {boolean} [won] */
function run(character, picks, won = false) {
  serial += 1;
  return {
    id: `run${serial}`,
    character,
    won,
    cardPicks: picks.map(([offered, picked, source = "combat"], i) => ({ floor: i + 2, offered, picked, source })),
  };
}

describe("rewardsOf", () => {
  test("keeps the rewards after fights and drops shops and events", () => {
    const r = run("ironclad", [[["a", "b", "c"], "a"], [["d"], "d", "shop"], [["e", "f"], null, "event"], [["g", "h", "i"], null, "elite"]]);
    assert.deepEqual(rewardsOf(r).map((p) => p.source), ["combat", "elite"]);
  });

  test("a run without picks has none", () => {
    assert.deepEqual(rewardsOf({}), []);
    assert.deepEqual(rewardsOf(null), []);
  });
});

describe("climbersWithRewards", () => {
  test("lists climbers by climbs with rewards, most first", () => {
    const runs = [run("silent", [[["a"], "a"]]), run("ironclad", [[["a"], "a"]]), run("ironclad", [[["a"], null]]), run("defect", [])];
    assert.deepEqual(climbersWithRewards(runs), [{ key: "ironclad", runs: 2 }, { key: "silent", runs: 1 }]);
  });
});

describe("signatureModel", () => {
  /** Offers "bash" n times and takes it k times, one reward a climb. */
  const offers = (character, id, n, k, won = false) =>
    Array.from({ length: n }, (_, i) => run(character, [[[id, "filler1", "filler2"], i < k ? id : null]], won));

  test("ranks cards by how reliably they are taken when offered", () => {
    const runs = [...offers("ironclad", "bash", 10, 9), ...offers("ironclad", "shrug", 10, 5), ...offers("ironclad", "clash", 10, 2)];
    const model = signatureModel(runs, "ironclad");
    assert.deepEqual(model.rows.map((row) => row.id), ["bash", "shrug", "clash"]);
    assert.equal(model.rows[0].offered, 10);
    assert.equal(model.rows[0].picked, 9);
    assert.equal(model.rows[0].rate, 0.9);
    assert.equal(model.offers, 30);
  });

  test("a card seen too few times does not make the list, however often it was taken", () => {
    const runs = [...offers("ironclad", "rare", SIGNATURE_MIN_OFFERS - 1, SIGNATURE_MIN_OFFERS - 1), ...offers("ironclad", "bash", 10, 6)];
    assert.deepEqual(signatureModel(runs, "ironclad").rows.map((row) => row.id), ["bash"]);
  });

  test("a lucky few offers cannot take a steady favorite's seat", () => {
    const steady = ["s1", "s2", "s3", "s4", "s5", "s6"].flatMap((id) => offers("ironclad", id, 40, 36));
    const model = signatureModel([...offers("ironclad", "few", 4, 4), ...steady], "ironclad");
    assert.equal(model.rows.length, SIGNATURE_ROWS);
    assert.ok(!model.rows.some((row) => row.id === "few"));
  });

  test("the cards on show run from the highest pick rate down", () => {
    const runs = [...offers("ironclad", "often", 77, 60), ...offers("ironclad", "sure", 24, 20), ...offers("ironclad", "half", 40, 20)];
    assert.deepEqual(signatureModel(runs, "ironclad").rows.map((row) => row.id), ["sure", "often", "half"]);
  });

  test("an upgraded offer counts as the same card", () => {
    const runs = [...offers("ironclad", "bash", 5, 3), ...offers("ironclad", "bash+1", 5, 3)];
    const model = signatureModel(runs, "ironclad");
    assert.equal(model.rows.length, 1);
    assert.equal(model.rows[0].offered, 10);
    assert.equal(model.rows[0].picked, 6);
  });

  test("counts the climbs a card was taken in, and the wins among them", () => {
    const runs = [...offers("ironclad", "bash", 6, 4, true), ...offers("ironclad", "bash", 4, 2, false)];
    const row = signatureModel(runs, "ironclad").rows[0];
    assert.equal(row.runs, 6);
    assert.equal(row.wins, 4);
  });

  test("shows one climber at a time", () => {
    const runs = [...offers("ironclad", "bash", 10, 9), ...offers("silent", "neutralize", 10, 9)];
    assert.deepEqual(signatureModel(runs, "silent").rows.map((row) => row.id), ["neutralize"]);
  });

  test("auto, or a climber with no rewards, shows the most played climber", () => {
    const runs = [...offers("ironclad", "bash", 10, 9), ...offers("silent", "neutralize", 4, 4)];
    assert.equal(signatureModel(runs, "auto").climber, "ironclad");
    assert.equal(signatureModel(runs, "watcher").climber, "ironclad");
  });

  test("no rewards on record, nothing to show", () => {
    const model = signatureModel([], "auto");
    assert.equal(model.climber, "");
    assert.deepEqual(model.rows, []);
    assert.deepEqual(model.climbers, []);
  });

  test("never lists more than its rows", () => {
    const runs = ["a", "b", "c", "d", "e", "f", "g", "h"].flatMap((id) => offers("ironclad", id, 6, 5));
    assert.equal(signatureModel(runs, "ironclad").rows.length, SIGNATURE_ROWS);
  });
});

describe("deckModel", () => {
  const ACTS = (n) => Array.from({ length: n }, (_, i) => ({ act: i + 1, nodes: [{ floor: i + 1, type: "combat" }] }));
  const logOf = (lost) => JSON.stringify({ v: 1, d: [], l: lost, f: [] });
  /** @param {number} size @param {object} [more] */
  const deckRun = (size, more = {}) => ({
    id: `deck${(serial += 1)}`, character: "ironclad", won: true, wasAbandoned: false, pathByAct: ACTS(3),
    deckAtEnd: Array.from({ length: size }, (_, i) => (i < 5 ? `card${i}+1` : `card${i}`)), ...more,
  });

  test("gives the typical size of a winning deck and how the sizes spread", () => {
    const model = deckModel([deckRun(20), deckRun(22), deckRun(24), deckRun(30), deckRun(40, { won: false })], "all");
    assert.equal(model.wins, 4);
    assert.equal(model.median, 23);
    assert.equal(model.bins.reduce((sum, bin) => sum + bin.count, 0), 4);
    assert.equal(model.bins[0].from, 20);
    assert.ok(model.bins[model.bins.length - 1].to >= 30);
  });

  test("draws no more bars than it is asked for", () => {
    const runs = Array.from({ length: 30 }, (_, i) => deckRun(16 + i));
    assert.ok(deckModel(runs, "all").bins.length <= 12);
    const few = deckModel(runs, "all", 7);
    assert.ok(few.bins.length <= 7);
    assert.equal(few.bins.reduce((sum, bin) => sum + bin.count, 0), 30);
  });

  test("counts the upgraded share of winning decks", () => {
    const model = deckModel([deckRun(20), deckRun(30)], "all");
    assert.equal(model.upgradedShare, 10 / 50);
  });

  test("sets wins against defeats that reached the last act only", () => {
    const deep = Array.from({ length: DECK_MIN_WINS }, () => deckRun(34, { won: false }));
    const early = Array.from({ length: 9 }, () => deckRun(12, { won: false, pathByAct: ACTS(1) }));
    const quit = deckRun(50, { won: false, wasAbandoned: true });
    const model = deckModel([deckRun(22), ...deep, ...early, quit], "all");
    assert.deepEqual(model.deepLosses, { runs: DECK_MIN_WINS, median: 34 });
  });

  test("too few deep defeats are not compared", () => {
    assert.equal(deckModel([deckRun(22), deckRun(30, { won: false })], "all").deepLosses, null);
  });

  test("cards removed come from the runs that kept a history", () => {
    const removed = [["strike", 0, 5, "r"], ["defend", 0, 9, "r"], ["bash", 0, 11, "t", "anger"]];
    const model = deckModel([deckRun(20, { log: logOf(removed) }), deckRun(20, { log: logOf([]) }), deckRun(20)], "all");
    assert.equal(model.removed, 1);
    assert.equal(deckModel([deckRun(20)], "all").removed, null);
  });

  test("one climber at a time, or everyone", () => {
    const runs = [deckRun(20), deckRun(30, { character: "silent" }), deckRun(32, { character: "silent" })];
    assert.equal(deckModel(runs, "silent").wins, 2);
    assert.equal(deckModel(runs, "all").wins, 3);
    assert.equal(deckModel(runs, "watcher").climber, "all");
    assert.deepEqual(deckModel(runs, "all").climbers, [{ key: "silent", runs: 2 }, { key: "ironclad", runs: 1 }]);
  });

  test("no wins, nothing to draw", () => {
    const model = deckModel([deckRun(20, { won: false })], "all");
    assert.equal(model.wins, 0);
    assert.deepEqual(model.bins, []);
  });
});

describe("skipModel", () => {
  /** A climb of `rewards` card rewards, `skips` of them passed on. */
  const skipRun = (rewards, skips, won = false) =>
    run("ironclad", Array.from({ length: rewards }, (_, i) => [["a", "b", "c"], i < skips ? null : "a"]), won);

  test("counts every reward and every skip", () => {
    const model = skipModel([skipRun(10, 2), skipRun(4, 4), run("silent", [[["x"], "x", "shop"]])]);
    assert.equal(model.rewards, 14);
    assert.equal(model.skipped, 6);
    assert.equal(model.share, 6 / 14);
  });

  test("splits steady climbs in thirds only once there are enough", () => {
    const few = Array.from({ length: SKIP_MIN_RUNS - 1 }, () => skipRun(10, 2));
    assert.deepEqual(skipModel(few).bands, []);
    const enough = Array.from({ length: SKIP_MIN_RUNS }, (_, i) => skipRun(10, i % 10, i < 5));
    const model = skipModel(enough);
    assert.equal(model.bands.length, 3);
    assert.equal(model.bands.reduce((sum, band) => sum + band.runs, 0), SKIP_MIN_RUNS);
    assert.ok(model.bands[0].to <= model.bands[2].from);
  });

  test("a climb with too few rewards is left out of the thirds", () => {
    const runs = [...Array.from({ length: SKIP_MIN_RUNS }, () => skipRun(SKIP_MIN_REWARDS, 1)), skipRun(SKIP_MIN_REWARDS - 1, 0)];
    assert.equal(skipModel(runs).runs, SKIP_MIN_RUNS);
  });

  test("each third carries its own win rate", () => {
    const runs = [
      ...Array.from({ length: 5 }, () => skipRun(10, 0, true)),
      ...Array.from({ length: 5 }, () => skipRun(10, 5, false)),
      ...Array.from({ length: 5 }, () => skipRun(10, 9, false)),
    ];
    const model = skipModel(runs);
    assert.deepEqual(model.bands.map((band) => band.rate), [1, 0, 0]);
    assert.equal(model.bands[0].to, 0);
    assert.equal(model.bands[2].from, 0.9);
  });

  test("climbs that all skip alike are not split into fewest and most", () => {
    const never = Array.from({ length: SKIP_MIN_RUNS }, (_, i) => skipRun(10, 0, i === 0));
    assert.deepEqual(skipModel(never).bands, []);
  });

  test("climbs with the same skip share land in the same third, whatever order they came in", () => {
    const runs = [
      ...Array.from({ length: 8 }, (_, i) => skipRun(10, 2, i < 4)),
      ...Array.from({ length: 4 }, () => skipRun(10, 0)),
      ...Array.from({ length: 4 }, () => skipRun(10, 8)),
    ];
    const forward = skipModel(runs).bands;
    const backward = skipModel(runs.slice().reverse()).bands;
    assert.deepEqual(forward, backward);
    assert.deepEqual(forward.map((band) => band.runs), [4, 8, 4]);
    assert.equal(forward[1].from, forward[1].to);
  });

  test("no rewards, nothing to say", () => {
    assert.deepEqual(skipModel([]), { rewards: 0, skipped: 0, share: 0, runs: 0, bands: [] });
  });
});

describe("campfireModel", () => {
  const logOf = (floors) => JSON.stringify({ v: 1, d: [], l: [], f: floors });
  /** @param {string[][]} choices one list per campfire, the first in act 1 and the rest in act 2 */
  const fireRun = (choices, won = false) => ({
    id: `fire${(serial += 1)}`,
    won,
    pathByAct: [
      { act: 1, nodes: [{ floor: 1, type: "rest" }] },
      { act: 2, nodes: choices.slice(1).map((_, i) => ({ floor: i + 2, type: "rest" })) },
    ],
    log: logOf(choices.map((rest) => ({ h: [50, 80], b: rest }))),
  });

  test("counts rests, upgrades and everything else, act by act", () => {
    const model = campfireModel([fireRun([["heal"], ["smith"], ["dig"]]), fireRun([["smith"], ["smith"]])]);
    assert.equal(model.fires, 5);
    assert.equal(model.rest, 1);
    assert.equal(model.smith, 3);
    assert.equal(model.other, 1);
    assert.deepEqual(model.acts, [{ act: 1, rest: 1, smith: 1, other: 0 }, { act: 2, rest: 0, smith: 2, other: 1 }]);
  });

  test("splits climbs by what they mostly did", () => {
    const runs = [fireRun([["heal"], ["heal"]], false), fireRun([["heal"], ["heal"], ["smith"]], true), fireRun([["smith"], ["smith"]], true)];
    const model = campfireModel(runs);
    assert.deepEqual(model.habits, [{ key: "rest", runs: 2, wins: 1, rate: 0.5 }, { key: "smith", runs: 1, wins: 1, rate: 1 }]);
  });

  test("a climb with one campfire has no habit", () => {
    assert.equal(campfireModel([fireRun([["heal"]])]).habits.reduce((sum, habit) => sum + habit.runs, 0), 0);
  });

  test("runs without a history have no campfires on record", () => {
    const model = campfireModel([{ id: "bare", won: true, pathByAct: [{ act: 1, nodes: [{ floor: 1, type: "rest" }] }] }]);
    assert.equal(model.fires, 0);
    assert.deepEqual(model.acts, []);
  });
});
