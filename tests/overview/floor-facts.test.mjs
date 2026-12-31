// Unit tests for Web/lib/ui/overview/floor-facts.js: the fights a run had, read
// from its path and, where the device kept it, its floor-by-floor history.
// Run: node --test tests/overview/*.test.mjs
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { fightsOf, fightsByRun, historyOf, lastActOf } from "../../Web/lib/ui/overview/floor-facts.js";

/** A run's history text, as lib/run-log.js writes it. @param {object[]} floors */
const logOf = (floors) => JSON.stringify({ v: 1, d: [], l: [], f: floors });

const PATH = Object.freeze([
  { act: 1, nodes: [{ floor: 1, type: "event", room: "neow" }, { floor: 2, type: "combat", room: "monster" }, { floor: 3, type: "rest", room: "rest_site" }, { floor: 4, type: "elite", room: "elite" }] },
  { act: 2, nodes: [{ floor: 5, type: "unknown", room: "unknown_monster" }, { floor: 6, type: "boss", room: "vantom_boss" }] },
]);

const FLOORS = Object.freeze([
  { h: [80, 80] },
  { h: [68, 80], d: 12, t: 4, w: ["nibbits_weak"], n: ["nibbit", "nibbit"] },
  { h: [80, 80], H: 12, b: ["heal"] },
  { h: [51, 80], d: 29, t: 7, w: ["phrog_parasite_elite"], n: ["phrog_parasite"] },
  { h: [45, 80], d: 6, t: 3, w: ["inklets_normal"], n: ["inklet", "inklet", "inklet"] },
  { h: [0, 80], d: 45, t: 9, w: ["vantom_boss"], n: ["vantom"] },
]);

const lost = Object.freeze({ id: "lost", won: false, wasAbandoned: false, killedBy: "vantom", floorReached: 6, pathByAct: PATH, log: logOf(FLOORS) });

describe("fightsOf with the floor history", () => {
  const fights = fightsOf(lost);

  test("lists only the floors that held a fight, in order", () => {
    assert.deepEqual(fights.map((f) => f.floor), [2, 4, 5, 6]);
  });

  test("names the fight without the game's strength suffix", () => {
    assert.deepEqual(fights.map((f) => f.fight), ["nibbits", "phrog_parasite", "inklets", "vantom"]);
  });

  test("keeps the act, enemies, damage, turns and HP", () => {
    assert.deepEqual(fights[1], {
      floor: 4, act: 1, type: "elite", fight: "phrog_parasite", enemies: ["phrog_parasite"],
      damage: 29, turns: 7, hp: 51, maxHp: 80, isFatal: false, isNamed: true,
    });
  });

  test("a fight behind a question mark takes its kind from the fight's name", () => {
    assert.equal(fights[2].type, "combat");
    assert.equal(fights[2].act, 2);
  });

  test("only the last fight of a lost run is the fatal one", () => {
    assert.deepEqual(fights.map((f) => f.isFatal), [false, false, false, true]);
  });
});

describe("fightsOf without the floor history", () => {
  const bare = { ...lost, id: "bare", log: undefined };

  test("still finds fights on the path, with unknown numbers", () => {
    const fights = fightsOf(bare);
    assert.deepEqual(fights.map((f) => f.floor), [2, 4, 6]);
    assert.equal(fights[0].damage, null);
    assert.equal(fights[0].turns, null);
    assert.deepEqual(fights[0].enemies, []);
  });

  test("a boss room names its own fight, and the killer names the last one", () => {
    const fights = fightsOf(bare);
    assert.equal(fights[2].fight, "vantom");
    assert.equal(fights[2].isFatal, true);
    const diedToElite = fightsOf({ ...bare, killedBy: "phrog_parasite", floorReached: 4, pathByAct: [PATH[0]] });
    assert.equal(diedToElite[1].fight, "phrog_parasite");
    assert.equal(diedToElite[1].isFatal, true);
  });

  test("a fight only its killer names is marked, since the same run could never tell of a win there", () => {
    const fights = fightsOf({ ...bare, killedBy: "phrog_parasite", floorReached: 4, pathByAct: [PATH[0]] });
    assert.equal(fights[1].isNamed, false);
    assert.equal(fightsOf(bare)[2].isNamed, true, "a boss room names itself");
    assert.equal(fightsOf(lost).every((f) => f.isNamed), true, "a history names every fight");
  });
});

describe("fightsOf on runs that did not die in a fight", () => {
  test("a win has no fatal fight", () => {
    assert.equal(fightsOf({ ...lost, won: true, killedBy: null }).some((f) => f.isFatal), false);
  });

  test("an abandoned run has no fatal fight", () => {
    assert.equal(fightsOf({ ...lost, wasAbandoned: true, killedBy: null }).some((f) => f.isFatal), false);
  });

  test("a run with no path has no fights", () => {
    assert.deepEqual(fightsOf({ id: "x" }), []);
    assert.deepEqual(fightsOf(null), []);
  });

  test("a history that is not valid text is ignored", () => {
    assert.equal(historyOf({ log: "{not json" }), null);
    assert.equal(fightsOf({ ...lost, log: "{not json" }).length, 3);
  });
});

describe("fightsByRun", () => {
  test("pairs every run with its fights and says whether it had a history", () => {
    const runs = [lost, { ...lost, id: "bare", log: undefined }];
    const rows = fightsByRun(runs);
    assert.equal(rows.length, 2);
    assert.equal(rows[0].run, lost);
    assert.equal(rows[0].hasHistory, true);
    assert.equal(rows[1].hasHistory, false);
  });

  test("answers from memory for the same list", () => {
    const runs = [lost];
    assert.equal(fightsByRun(runs), fightsByRun(runs));
    assert.notEqual(fightsByRun(runs), fightsByRun([lost]));
  });
});

describe("historyOf", () => {
  test("reads a run's history once and hands the same one back", () => {
    const run = { ...lost };
    assert.equal(historyOf(run), historyOf(run));
    assert.equal(historyOf(run).floors.length, FLOORS.length);
  });

  test("a run without one has none, and nothing that is not a run does", () => {
    assert.equal(historyOf({ id: "x" }), null);
    assert.equal(historyOf(null), null);
    assert.equal(historyOf("run"), null);
  });
});

describe("lastActOf", () => {
  test("is the highest act the path reached", () => {
    assert.equal(lastActOf(lost), 2);
    assert.equal(lastActOf({ pathByAct: [] }), 0);
    assert.equal(lastActOf({}), 0);
  });
});
