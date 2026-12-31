// Unit tests for Web/lib/ui/overview/goals-model.js: a goal the player sets,
// and how far along they are.
// Run: node --test tests/overview/*.test.mjs
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { GOALS, GOAL_LABELS, goalModel } from "../../Web/lib/ui/overview/goals-model.js";

const NOW = new Date(2026, 11, 31, 12).getTime();
const FACTS = Object.freeze({
  now: NOW,
  roster: ["ironclad", "silent", "defect"],
  maxAscension: 10,
  isLadderRun: (run) => run.gameMode !== "daily",
});
let serial = 0;

/** @param {number} day of December 2026 @param {object} [more] */
function run(day, more = {}) {
  serial += 1;
  return { id: `run${serial}`, character: "ironclad", gameMode: "standard", won: true, ascension: 0, endedAt: new Date(2026, 11, day), ...more };
}

const goal = (runs, kind, target) => goalModel(runs, { goal: kind, target: String(target) }, FACTS);

describe("goalModel", () => {
  test("every goal has a label", () => {
    for (const kind of GOALS) assert.ok(GOAL_LABELS[kind], kind);
  });

  test("wins counts every win toward the target", () => {
    const model = goal([run(1), run(2), run(3, { won: false })], "wins", 10);
    assert.equal(model.value, 2);
    assert.equal(model.target, 10);
    assert.equal(model.share, 0.2);
    assert.equal(model.isDone, false);
    assert.equal(model.text, "Win 10 climbs");
  });

  test("a goal that is met is done, and its bar is full, never more", () => {
    const model = goal([run(1), run(2), run(3)], "wins", 2);
    assert.equal(model.isDone, true);
    assert.equal(model.share, 1);
    assert.equal(model.value, 3);
  });

  test("one win reads as one climb", () => {
    assert.equal(goal([], "wins", 1).text, "Win 1 climb");
  });

  test("streak measures the best run of wins, and notes the current one", () => {
    const runs = [run(1), run(2), run(3), run(4, { won: false }), run(5)];
    const model = goal(runs, "streak", 5);
    assert.equal(model.value, 3);
    assert.equal(model.text, "Win 5 in a row");
    assert.match(model.note, /1 now/);
  });

  test("ascension is the highest level won on the ladder, capped at the game's top level", () => {
    const runs = [run(1, { ascension: 4 }), run(2, { ascension: 9, gameMode: "daily" }), run(3, { ascension: 7, won: false })];
    const model = goal(runs, "ascension", 50);
    assert.equal(model.target, 10);
    assert.equal(model.value, 4);
    assert.equal(model.text, "Win at Ascension 10");
  });

  test("roster lights a pip for each climber with a win", () => {
    const model = goal([run(1), run(2, { character: "silent", won: false }), run(3, { character: "defect" })], "roster", 99);
    assert.equal(model.target, 3);
    assert.equal(model.value, 2);
    assert.deepEqual(model.pips, [{ key: "ironclad", isDone: true }, { key: "silent", isDone: false }, { key: "defect", isDone: true }]);
    assert.equal(model.text, "Win with every climber");
  });

  test("rosterAscension asks for a win at the level or above with every climber", () => {
    const runs = [run(1, { ascension: 5 }), run(2, { character: "silent", ascension: 4 }), run(3, { character: "defect", ascension: 9 })];
    const model = goal(runs, "rosterAscension", 5);
    assert.equal(model.value, 2);
    assert.equal(model.target, 3);
    assert.deepEqual(model.pips.map((p) => p.isDone), [true, false, true]);
    assert.equal(model.text, "Win at Ascension 5 with every climber");
  });

  test("month counts wins in the calendar month of now", () => {
    const runs = [run(1), run(20), { ...run(1), endedAt: new Date(2026, 10, 30) }];
    const model = goal(runs, "month", 4);
    assert.equal(model.value, 2);
    assert.equal(model.text, "Win 4 climbs this month");
  });

  test("an unknown goal is the wins goal, and a target that is not a number is 1", () => {
    const model = goalModel([run(1)], { goal: "nonsense", target: "many" }, FACTS);
    assert.equal(model.goal, "wins");
    assert.equal(model.target, 1);
    assert.equal(model.isDone, true);
  });

  test("goals without pips carry none", () => {
    assert.equal(goal([run(1)], "wins", 5).pips, null);
  });
});
