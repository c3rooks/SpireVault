// Unit tests for Web/lib/ui/overview/records-model.js: the Trophy shelf.
// Run: node --test tests/overview/*.test.mjs
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { recordsModel } from "../../Web/lib/ui/overview/records-model.js";

const HELPERS = Object.freeze({ isLadderRun: (run) => run.gameMode !== "daily" });
let serial = 0;

/** @param {number} day of December 2026 @param {object} [more] */
function run(day, more = {}) {
  serial += 1;
  return {
    id: `run${serial}`, character: "ironclad", gameMode: "standard", won: true, wasAbandoned: false,
    ascension: 0, playTimeSeconds: 3000, floorReached: 48, currentHp: 40, maxHp: 80,
    deckAtEnd: Array.from({ length: 25 }, (_, i) => `card${i}`), relics: ["a", "b", "c"],
    endedAt: new Date(2026, 11, day), ...more,
  };
}

const byKind = (rows) => Object.fromEntries(rows.map((row) => [row.kind, row]));

describe("recordsModel", () => {
  test("no runs, an empty shelf", () => {
    assert.deepEqual(recordsModel([], HELPERS), []);
  });

  test("losses alone hold only the records a loss can hold", () => {
    const rows = recordsModel([run(1, { won: false, relics: ["a", "b"] })], HELPERS);
    assert.deepEqual(rows.map((row) => row.kind), ["relics"]);
    assert.equal(rows[0].detail, "In one climb");
  });

  test("fastest win is the shortest timed win, as a clock", () => {
    const quick = run(3, { playTimeSeconds: 1421 });
    const rows = byKind(recordsModel([run(1), quick, run(5, { won: false, playTimeSeconds: 60 })], HELPERS));
    assert.equal(rows.fastest.runId, quick.id);
    assert.equal(rows.fastest.value, "23:41");
  });

  test("a win without a time cannot be the fastest", () => {
    const rows = byKind(recordsModel([run(1, { playTimeSeconds: 0 })], HELPERS));
    assert.equal(rows.fastest, undefined);
  });

  test("highest ascension goes to the first win at that level, off-ladder runs aside", () => {
    const first = run(4, { ascension: 7 });
    const rows = byKind(recordsModel([run(2, { ascension: 3 }), first, run(9, { ascension: 7 }), run(10, { ascension: 9, gameMode: "daily" })], HELPERS));
    assert.equal(rows.ascension.value, "A7");
    assert.equal(rows.ascension.runId, first.id);
  });

  test("longest streak names the win that set it", () => {
    const capper = run(4);
    const runs = [run(1, { won: false }), run(2), run(3), capper, run(5, { won: false }), run(6), run(7)];
    const rows = byKind(recordsModel(runs, HELPERS));
    assert.equal(rows.streak.value, "3");
    assert.equal(rows.streak.unit, "wins");
    assert.equal(rows.streak.runId, capper.id);
  });

  test("one win is not a streak", () => {
    const rows = byKind(recordsModel([run(1), run(2, { won: false })], HELPERS));
    assert.equal(rows.streak, undefined);
  });

  test("closest call is the win with the least HP left", () => {
    const close = run(2, { currentHp: 3, maxHp: 72 });
    const rows = byKind(recordsModel([run(1), close, run(3, { won: false, currentHp: 1 })], HELPERS));
    assert.equal(rows.closest.runId, close.id);
    assert.equal(rows.closest.value, "3");
    assert.equal(rows.closest.detail, "left of 72");
  });

  test("a win from the Steam copy, which carries no final HP, takes it from the end of its floor history", () => {
    const log = JSON.stringify({ v: 1, d: [], l: [], f: [{ h: [70, 70] }, { h: [31, 70], d: 39 }, { h: [4, 70], d: 27 }] });
    const fromCopy = run(2, { currentHp: undefined, maxHp: undefined, log });
    const rows = byKind(recordsModel([run(1), fromCopy], HELPERS));
    assert.equal(rows.closest.runId, fromCopy.id);
    assert.equal(rows.closest.value, "4");
    assert.equal(rows.closest.detail, "left of 70");
  });

  test("a win with neither a final HP nor a history cannot be the closest call", () => {
    const rows = byKind(recordsModel([run(1, { currentHp: undefined, maxHp: undefined })], HELPERS));
    assert.equal(rows.closest, undefined);
  });

  test("leanest and biggest winning decks", () => {
    const lean = run(2, { deckAtEnd: ["a", "b", "c"] });
    const big = run(3, { deckAtEnd: Array.from({ length: 40 }, (_, i) => `c${i}`) });
    const rows = byKind(recordsModel([run(1), lean, big], HELPERS));
    assert.equal(rows.lean.value, "3");
    assert.equal(rows.lean.runId, lean.id);
    assert.equal(rows.big.value, "40");
    assert.equal(rows.big.runId, big.id);
  });

  test("a single win is not listed as both its leanest and biggest deck", () => {
    const kinds = recordsModel([run(1)], HELPERS).map((row) => row.kind);
    assert.ok(kinds.includes("lean"));
    assert.ok(!kinds.includes("big"));
  });

  test("most relics counts any climb", () => {
    const hoard = run(2, { won: false, relics: Array.from({ length: 21 }, (_, i) => `r${i}`) });
    const rows = byKind(recordsModel([run(1), hoard], HELPERS));
    assert.equal(rows.relics.value, "21");
    assert.equal(rows.relics.runId, hoard.id);
  });

  test("every plaque carries what opens its run", () => {
    for (const row of recordsModel([run(1), run(2), run(3)], HELPERS)) {
      assert.ok(row.runId, row.kind);
      assert.equal(row.character, "ironclad");
      assert.ok(Number.isFinite(row.when), row.kind);
      assert.ok(row.title && row.value, row.kind);
    }
  });

  test("the shelf keeps its order", () => {
    const runs = [run(1, { ascension: 2, deckAtEnd: ["a"] }), run(2), run(3)];
    assert.deepEqual(recordsModel(runs, HELPERS).map((row) => row.kind), ["fastest", "ascension", "streak", "closest", "lean", "big", "relics"]);
  });
});
