// Unit tests for Web/lib/ui/overview/scope.js: which runs a widget counts when
// it is scoped to a climber, a time range or a party.
// Run: node --test tests/overview/*.test.mjs
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { SPANS, SPAN_LABELS, scopeRuns, scopeText } from "../../Web/lib/ui/overview/scope.js";

const DAY = 86_400_000;
const NOW = new Date(2026, 11, 31, 12).getTime();

/** @param {number} daysAgo @param {object} [more] */
function run(daysAgo, more = {}) {
  return { id: `r${daysAgo}`, character: "ironclad", partySize: 1, won: false, endedAt: new Date(NOW - daysAgo * DAY), ...more };
}

describe("scopeRuns", () => {
  const runs = Object.freeze([
    run(1),
    run(10, { character: "silent" }),
    run(40, { partySize: 2 }),
    run(100, { character: "silent", partySize: 3 }),
    run(400),
  ]);

  test("no scope returns every run, in the same order", () => {
    assert.deepEqual(scopeRuns(runs, {}, NOW).map((r) => r.id), ["r1", "r10", "r40", "r100", "r400"]);
  });

  test("does not change the list it was given", () => {
    const before = runs.map((r) => r.id);
    scopeRuns(runs, { span: "last50", climber: "silent" }, NOW);
    assert.deepEqual(runs.map((r) => r.id), before);
  });

  test("a climber keeps only that climber's runs", () => {
    assert.deepEqual(scopeRuns(runs, { climber: "silent" }, NOW).map((r) => r.id), ["r10", "r100"]);
  });

  test("solo and co-op split on party size", () => {
    assert.deepEqual(scopeRuns(runs, { party: "coop" }, NOW).map((r) => r.id), ["r40", "r100"]);
    assert.deepEqual(scopeRuns(runs, { party: "solo" }, NOW).map((r) => r.id), ["r1", "r10", "r400"]);
  });

  test("last 30 and 90 days count back from now", () => {
    assert.deepEqual(scopeRuns(runs, { span: "30d" }, NOW).map((r) => r.id), ["r1", "r10"]);
    assert.deepEqual(scopeRuns(runs, { span: "90d" }, NOW).map((r) => r.id), ["r1", "r10", "r40"]);
  });

  test("this year is the calendar year of now", () => {
    assert.deepEqual(scopeRuns(runs, { span: "year" }, NOW).map((r) => r.id), ["r1", "r10", "r40", "r100"]);
  });

  test("last 50 climbs keeps the newest fifty of what the other scopes left", () => {
    const many = Array.from({ length: 60 }, (_, i) => run(i + 1, { character: i % 2 ? "silent" : "ironclad" }));
    assert.equal(scopeRuns(many, { span: "last50" }, NOW).length, 50);
    assert.equal(scopeRuns(many, { span: "last50" }, NOW)[0].id, "r1");
    assert.equal(scopeRuns(many, { span: "last50", climber: "silent" }, NOW).length, 30);
  });

  test("an undated run counts for all time only", () => {
    const undated = [{ id: "x", character: "ironclad", partySize: 1 }];
    assert.equal(scopeRuns(undated, {}, NOW).length, 1);
    assert.equal(scopeRuns(undated, { span: "30d" }, NOW).length, 0);
    assert.equal(scopeRuns(undated, { span: "year" }, NOW).length, 0);
  });

  test("an unknown scope value counts as all", () => {
    assert.equal(scopeRuns(runs, { span: "nonsense", party: "nonsense" }, NOW).length, runs.length);
  });

  test("dates kept as text are read too", () => {
    const text = [{ id: "t", character: "ironclad", partySize: 1, endedAt: new Date(NOW - 2 * DAY).toISOString() }];
    assert.equal(scopeRuns(text, { span: "30d" }, NOW).length, 1);
  });
});

describe("scope wording", () => {
  test("every span has a label", () => {
    for (const span of SPANS) assert.ok(SPAN_LABELS[span], span);
  });

  test("all-everything says nothing", () => {
    assert.equal(scopeText({ climber: "all", span: "all", party: "all" }, (key) => key), "");
  });

  test("names the parts that narrow it, climber first", () => {
    const name = (key) => ({ ironclad: "Ironclad" })[key] || key;
    assert.equal(scopeText({ climber: "ironclad", span: "30d", party: "all" }, name), "Ironclad, last 30 days");
    assert.equal(scopeText({ climber: "all", span: "last50", party: "coop" }, name), "Co-op, last 50 climbs");
  });
});
