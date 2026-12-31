// Unit tests for Web/lib/ui/overview/runs-behind.js: the runs behind one bar
// of a graph or one day of the calendar.
// Run: node --test tests/overview/*.test.mjs
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { runLine, runsBehind } from "../../Web/lib/ui/overview/runs-behind.js";

/** @param {string} id @param {number} day of November 2026 @param {object} [more] */
const run = (id, day, more = {}) => ({ id, character: "ironclad", partySize: 1, won: false, wasAbandoned: false, floorReached: 10, ascension: 2, endedAt: new Date(2026, 10, day, 20), ...more });

const RUNS = Object.freeze([
  run("a", 3, { floorReached: 12 }),
  run("b", 9, { floorReached: 14, won: true }),
  run("c", 9, { floorReached: 30, partySize: 2 }),
  run("d", 12, { floorReached: 13, wasAbandoned: true }),
  { id: "undated", character: "silent", partySize: 1, floorReached: 13 },
]);

describe("runsBehind a floor bar", () => {
  test("lists the runs that ended in the bar's floors, newest first", () => {
    const found = runsBehind("floor:12:14", RUNS);
    assert.deepEqual(found.runs.map((r) => r.id), ["d", "b", "a", "undated"]);
    assert.equal(found.title, "Ended on floors 12 to 14");
  });

  test("a bar one floor wide says so", () => {
    assert.equal(runsBehind("floor:30:30", RUNS).title, "Ended on floor 30");
    assert.deepEqual(runsBehind("floor:30", RUNS).runs.map((r) => r.id), ["c"]);
  });

  test("floors that are not numbers find nothing", () => {
    assert.equal(runsBehind("floor:x:y", RUNS), null);
  });
});

describe("runsBehind a calendar day", () => {
  test("lists the runs of that day", () => {
    const found = runsBehind("day:2026-11-09:all", RUNS);
    assert.deepEqual(found.runs.map((r) => r.id).sort(), ["b", "c"]);
    assert.equal(found.title, "Nov 9, 2026");
  });

  test("solo and co-op narrow the day the way the calendar does", () => {
    assert.deepEqual(runsBehind("day:2026-11-09:solo", RUNS).runs.map((r) => r.id), ["b"]);
    assert.deepEqual(runsBehind("day:2026-11-09:coop", RUNS).runs.map((r) => r.id), ["c"]);
  });

  test("a day that is not a date finds nothing", () => {
    assert.equal(runsBehind("day:someday:all", RUNS), null);
  });
});

describe("runsBehind anything else", () => {
  test("an unknown kind finds nothing", () => {
    assert.equal(runsBehind("nonsense:1", RUNS), null);
    assert.equal(runsBehind("", RUNS), null);
    assert.equal(runsBehind(undefined, RUNS), null);
  });

  test("the list it was given is left as it was", () => {
    const before = RUNS.map((r) => r.id);
    runsBehind("floor:1:99", RUNS);
    assert.deepEqual(RUNS.map((r) => r.id), before);
  });
});

describe("runLine", () => {
  test("says how a run ended, where, at what level and when", () => {
    assert.deepEqual(runLine(RUNS[1]), { id: "b", character: "ironclad", result: "win", resultLabel: "Victory", level: "A2", floor: 14, date: "Nov 9, 2026" });
    assert.equal(runLine(RUNS[0]).resultLabel, "Defeat");
    assert.equal(runLine(RUNS[3]).result, "abandon");
    assert.equal(runLine(RUNS[3]).resultLabel, "Abandoned");
  });

  test("a run with no date or level leaves them empty", () => {
    const line = runLine(RUNS[4]);
    assert.equal(line.date, "");
    assert.equal(line.level, "");
  });
});
