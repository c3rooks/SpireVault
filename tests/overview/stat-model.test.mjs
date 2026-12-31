// Unit tests for Web/lib/ui/overview/stat-model.js: the stat tile's numbers
// ("Build your own stat"): one number over a climber, a time range and a party.
// Run: node --test tests/overview/*.test.mjs
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { STAT_CHOICES, statModel } from "../../Web/lib/ui/overview/stat-model.js";

const NOW = new Date(2026, 11, 31, 12).getTime();
const NEEDS = "Needs runs read from your save folder";
const NO_CLIMBS = "No climbs to count";
const NAMES = Object.freeze({ ironclad: "Ironclad", silent: "Silent", defect: "Defect" });
const HELPERS = Object.freeze({
  isLadderRun: (run) => run.gameMode !== "daily",
  characterName: (key) => NAMES[key] || key,
});

/** Noon on a local day. @param {number} year @param {number} month 1 to 12 @param {number} day */
const at = (year, month, day) => new Date(year, month - 1, day, 12);
/** A run's history text, as lib/run-log.js writes it. @param {number[]} gold gold gained, floor by floor */
const logOf = (gold) => JSON.stringify({ v: 1, d: [], l: [], f: gold.map((gained) => (gained ? { G: gained } : {})) });
const node = (floor, type, room) => ({ floor, type, room });
const pick = (picked) => ({ floor: 2, offered: ["bash", "anger", "cleave"], picked, source: "combat" });

const ACT_ONE = Object.freeze({ act: 1, nodes: [node(1, "event", "neow"), node(2, "combat", "monster"), node(3, "elite", "elite"), node(4, "boss", "vantom_boss")] });
const ACT_TWO = Object.freeze({ act: 2, nodes: [node(5, "elite", "elite"), node(6, "boss", "the_kin_boss")] });
const FULL_PATH = Object.freeze([ACT_ONE, ACT_TWO]);
/** Quit in the middle of its second elite fight. */
const QUIT_PATH = Object.freeze([{ act: 1, nodes: [node(1, "event", "neow"), node(2, "elite", "elite"), node(3, "elite", "elite")] }]);

let serial = 0;
/** A win by default: Ironclad, solo, A0, six floors in half an hour. @param {Date} when @param {object} [more] */
function run(when, more = {}) {
  serial += 1;
  return Object.freeze({
    id: `run${serial}`, character: "ironclad", partySize: 1, gameMode: "standard", ascension: 0, won: true, wasAbandoned: false,
    floorReached: 6, playTimeSeconds: 1800, startedAt: null, endedAt: when, ...more,
  });
}

const RUNS = Object.freeze([
  // Ironclad, solo, this week: two wins on top of a loss to the first boss.
  run(at(2026, 12, 30), { ascension: 5, playTimeSeconds: 1831, pathByAct: FULL_PATH, log: logOf([0, 20, 35, 100, 30, 0]), cardPicks: [pick("anger"), pick(null), pick("cleave")] }),
  run(at(2026, 12, 29), { ascension: 4, playTimeSeconds: 2100, pathByAct: FULL_PATH, cardPicks: [pick("bash")] }),
  run(at(2026, 12, 28), { ascension: 6, won: false, killedBy: "vantom", floorReached: 4, playTimeSeconds: 1200, pathByAct: [ACT_ONE], log: logOf([0, 15, 30, 0]), cardPicks: [pick("anger"), pick(null)] }),
  // Silent, earlier this month: three wins (two in co-op), none with a history.
  run(at(2026, 12, 21), { character: "silent", partySize: 2, ascension: 2, playTimeSeconds: 2400, pathByAct: FULL_PATH, cardPicks: [] }),
  run(at(2026, 12, 20), { character: "silent", partySize: 3, ascension: 1, playTimeSeconds: 2700, pathByAct: FULL_PATH }),
  run(at(2026, 12, 19), { character: "silent", playTimeSeconds: 3000 }),
  // Silent, 40 days ago: left open overnight, then abandoned.
  run(at(2026, 11, 21), { character: "silent", won: false, wasAbandoned: true, floorReached: 3, playTimeSeconds: 20000, pathByAct: QUIT_PATH }),
  // Last year's daily win: the fastest, off the ladder and out of every streak.
  run(at(2025, 11, 26), { ascension: 7, gameMode: "daily", playTimeSeconds: 900 }),
]);

const ctxOf = (runs) => ({ runs, now: NOW, h: HELPERS });
const CTX = ctxOf(RUNS);
const EVERYTHING = Object.freeze({ climber: "all", span: "all", party: "all" });
/** @param {string} stat @param {object} [scope] @param {object} [ctx] */
const stat = (name, scope = EVERYTHING, ctx = CTX) => statModel(ctx, { stat: name, ...scope });
/** The four things a tile draws, without its label and scope caption. */
const face = (model) => ({ tone: model.tone, value: model.value, unit: model.unit, note: model.note });

describe("stat choices", () => {
  test("are listed in the gear's order", () => {
    assert.deepEqual(Object.keys(STAT_CHOICES), [
      "climbs", "wins", "winRate", "streak", "bestStreak", "hours", "avgClimb", "fastestWin",
      "bestWin", "avgFloor", "winsMonth", "bossesBeaten", "elitesBeaten", "goldEarned", "cardsPicked",
    ]);
    assert.ok(Object.isFrozen(STAT_CHOICES));
  });

  test("every choice draws a labelled tile in a tone the stylesheet knows", () => {
    const tones = ["accent", "win", "loss", "gold", "info", "violet"];
    for (const [key, label] of Object.entries(STAT_CHOICES)) {
      const model = stat(key);
      assert.equal(model.label, label, key);
      assert.ok(tones.includes(model.tone), `${key} tone ${model.tone}`);
      for (const field of ["value", "unit", "note", "scope"]) assert.equal(typeof model[field], "string", `${key}.${field}`);
      assert.notEqual(model.value, "", key);
    }
  });

  test("a stat it does not know counts climbs", () => {
    assert.deepEqual(statModel(CTX, { stat: "nonsense" }), stat("climbs"));
    assert.deepEqual(statModel(CTX, { stat: "toString" }), stat("climbs"));
    assert.deepEqual(statModel(CTX, {}), stat("climbs"));
  });
});

describe("the six stats the tile always had, over every climb", () => {
  test("climbs", () => {
    assert.deepEqual(stat("climbs"), { label: "Climbs", tone: "accent", value: "8", unit: "", note: "3 this week", scope: "" });
  });

  test("hours played count an idle climb as a typical one", () => {
    assert.deepEqual(stat("hours"), { label: "Hours played", tone: "info", value: "4.5", unit: "h", note: "1.4h this week", scope: "" });
  });

  test("ten hours and more are whole hours", () => {
    const long = RUNS.map((r) => ({ ...r, playTimeSeconds: 7200 }));
    assert.deepEqual(face(stat("hours", EVERYTHING, ctxOf(long))), { tone: "info", value: "16", unit: "h", note: "6.0h this week" });
  });

  test("typical climb is the median, with the pace per floor", () => {
    assert.deepEqual(stat("avgClimb"), { label: "Typical climb", tone: "violet", value: "38m", unit: "", note: "5:50 per floor", scope: "" });
  });

  test("typical climb without a timed climb says so", () => {
    const untimed = RUNS.map((r) => ({ ...r, playTimeSeconds: 0 }));
    assert.deepEqual(face(stat("avgClimb", EVERYTHING, ctxOf(untimed))), { tone: "violet", value: "—", unit: "", note: "Needs timed climbs" });
  });

  test("a typical climb over an hour reads in hours and minutes", () => {
    const slow = RUNS.map((r) => ({ ...r, playTimeSeconds: 3900 }));
    assert.equal(stat("avgClimb", EVERYTHING, ctxOf(slow)).value, "1h 05m");
  });

  test("highest win is the top ascension won on the ladder", () => {
    assert.deepEqual(stat("bestWin"), { label: "Highest win", tone: "gold", value: "A5", unit: "", note: "Ironclad", scope: "" });
  });

  test("highest win without a win", () => {
    const losses = RUNS.map((r) => ({ ...r, won: false }));
    assert.deepEqual(face(stat("bestWin", EVERYTHING, ctxOf(losses))), { tone: "gold", value: "—", unit: "", note: "No victories yet" });
  });

  test("wins this month", () => {
    assert.deepEqual(stat("winsMonth"), { label: "Wins this month", tone: "win", value: "5", unit: "", note: "of 6 climbs this month", scope: "" });
  });

  test("average floor", () => {
    assert.deepEqual(stat("avgFloor"), { label: "Average floor", tone: "violet", value: "5", unit: "", note: "best 6", scope: "" });
  });

  test("average floor with no floor on record", () => {
    const bare = RUNS.map((r) => ({ ...r, floorReached: null }));
    assert.deepEqual(face(stat("avgFloor", EVERYTHING, ctxOf(bare))), { tone: "violet", value: "—", unit: "", note: "" });
  });
});

describe("the new stats, over every climb", () => {
  test("wins says how many climbs they came from", () => {
    assert.deepEqual(face(stat("wins")), { tone: "win", value: "6", unit: "", note: "of 8 climbs" });
  });

  test("win rate is the percent of climbs won, to one decimal", () => {
    assert.deepEqual(face(stat("winRate")), { tone: "win", value: "75.0", unit: "%", note: "6 wins in 8" });
    assert.equal(stat("winRate", { span: "30d" }).value, "83.3");
  });

  test("win streak is the one running now, and names the best", () => {
    assert.deepEqual(face(stat("streak")), { tone: "win", value: "2", unit: "", note: "best 3" });
  });

  test("best win streak names the one running now", () => {
    assert.deepEqual(face(stat("bestStreak")), { tone: "gold", value: "3", unit: "", note: "now on 2" });
  });

  test("fastest win is the shortest timed win, as a clock, with who and when", () => {
    assert.deepEqual(face(stat("fastestWin")), { tone: "info", value: "15:00", unit: "", note: "Ironclad, Nov 26" });
    assert.deepEqual(face(stat("fastestWin", { span: "year" })), { tone: "info", value: "30:31", unit: "", note: "Ironclad, Dec 30" });
  });

  test("a fastest win over an hour keeps its hours", () => {
    const slow = [run(at(2026, 12, 1), { playTimeSeconds: 3731 })];
    assert.equal(stat("fastestWin", EVERYTHING, ctxOf(slow)).value, "1:02:11");
  });

  test("fastest win needs a win with a time", () => {
    const untimed = RUNS.map((r) => ({ ...r, playTimeSeconds: 0 }));
    assert.deepEqual(face(stat("fastestWin", EVERYTHING, ctxOf(untimed))), { tone: "info", value: "—", unit: "", note: "No timed wins yet" });
  });

  test("bosses beaten leaves out the boss that ended a climb", () => {
    assert.deepEqual(face(stat("bossesBeaten")), { tone: "win", value: "8", unit: "", note: "in 6 of 8 climbs" });
  });

  test("elites beaten leaves out the fight an abandoned climb was quit in", () => {
    assert.deepEqual(face(stat("elitesBeaten")), { tone: "win", value: "10", unit: "", note: "in 6 of 8 climbs" });
  });

  test("gold earned adds up every floor of the climbs that kept their history", () => {
    assert.deepEqual(face(stat("goldEarned")), { tone: "gold", value: "230", unit: "", note: "in 2 of 8 climbs" });
  });

  test("cards picked counts the rewards a card was taken from", () => {
    assert.deepEqual(face(stat("cardsPicked")), { tone: "violet", value: "4", unit: "", note: "in 3 of 8 climbs" });
  });

  test("a big count is shortened to fit the tile", () => {
    const rich = (gold) => stat("goldEarned", EVERYTHING, ctxOf([run(at(2026, 12, 1), { log: logOf([gold]) })]));
    assert.deepEqual([rich(9420).value, rich(9420).unit], ["9,420", ""]);
    assert.deepEqual([rich(12345).value, rich(12345).unit], ["12.3", "k"]);
    assert.deepEqual([rich(734512).value, rich(734512).unit], ["735", "k"]);
    assert.deepEqual([rich(999600).value, rich(999600).unit], ["1.0", "M"]);
    assert.equal(rich(9420).note, "in 1 climb");
  });
});

describe("narrowing the scope", () => {
  test("a climber counts only that climber's climbs", () => {
    const silent = { ...EVERYTHING, climber: "silent" };
    assert.deepEqual(face(stat("climbs", silent)), { tone: "accent", value: "4", unit: "", note: "0 this week" });
    assert.deepEqual(face(stat("wins", silent)), { tone: "win", value: "3", unit: "", note: "of 4 climbs" });
    assert.deepEqual(face(stat("hours", silent)), { tone: "info", value: "3.0", unit: "h", note: "0.0h this week" });
    assert.deepEqual(face(stat("streak", silent)), { tone: "win", value: "3", unit: "", note: "best 3" });
    assert.deepEqual(face(stat("bestWin", silent)), { tone: "gold", value: "A2", unit: "", note: "Silent" });
    assert.deepEqual(face(stat("fastestWin", silent)), { tone: "info", value: "40:00", unit: "", note: "Silent, Dec 21" });
    assert.deepEqual(face(stat("bossesBeaten", silent)), { tone: "win", value: "4", unit: "", note: "in 3 of 4 climbs" });
    assert.deepEqual(face(stat("elitesBeaten", silent)), { tone: "win", value: "5", unit: "", note: "in 3 of 4 climbs" });
  });

  test("a time range counts only the climbs inside it", () => {
    assert.equal(stat("climbs", { span: "30d" }).value, "6");
    assert.equal(stat("climbs", { span: "90d" }).value, "7");
    assert.equal(stat("climbs", { span: "year" }).value, "7");
    assert.equal(stat("climbs", { span: "last50" }).value, "8");
    assert.deepEqual(face(stat("wins", { span: "30d" })), { tone: "win", value: "5", unit: "", note: "of 6 climbs" });
  });

  test("solo and co-op split the climbs", () => {
    assert.equal(stat("climbs", { party: "coop" }).value, "2");
    assert.equal(stat("climbs", { party: "solo" }).value, "6");
    assert.deepEqual(face(stat("winRate", { party: "coop" })), { tone: "win", value: "100.0", unit: "%", note: "2 wins in 2" });
  });

  test("climber and time range narrow together", () => {
    const recent = { climber: "ironclad", span: "30d", party: "all" };
    assert.deepEqual(face(stat("goldEarned", recent)), { tone: "gold", value: "230", unit: "", note: "in 2 of 3 climbs" });
    assert.deepEqual(face(stat("cardsPicked", recent)), { tone: "violet", value: "4", unit: "", note: "in 3 climbs" });
    assert.deepEqual(face(stat("bossesBeaten", recent)), { tone: "win", value: "4", unit: "", note: "in 3 climbs" });
    assert.deepEqual(face(stat("elitesBeaten", recent)), { tone: "win", value: "5", unit: "", note: "in 3 climbs" });
    assert.deepEqual(face(stat("bestStreak", recent)), { tone: "gold", value: "2", unit: "", note: "now on 2" });
    assert.deepEqual(face(stat("winsMonth", recent)), { tone: "win", value: "2", unit: "", note: "of 3 climbs this month" });
    assert.deepEqual(face(stat("avgFloor", recent)), { tone: "violet", value: "5", unit: "", note: "best 6" });
    assert.deepEqual(face(stat("avgClimb", recent)), { tone: "violet", value: "31m", unit: "", note: "5:05 per floor" });
  });

  test("a setting left out counts as all", () => {
    assert.deepEqual(statModel(CTX, { stat: "wins" }), stat("wins"));
    assert.deepEqual(statModel(CTX, { stat: "wins", climber: "silent" }), stat("wins", { ...EVERYTHING, climber: "silent" }));
  });
});

describe("the scope caption", () => {
  test("says nothing when nothing narrows", () => {
    assert.equal(stat("climbs").scope, "");
  });

  test("names what narrows, climber first, in the page's own names", () => {
    assert.equal(stat("climbs", { ...EVERYTHING, climber: "ironclad" }).scope, "Ironclad");
    assert.equal(stat("wins", { climber: "ironclad", span: "30d", party: "all" }).scope, "Ironclad, last 30 days");
    assert.equal(stat("wins", { climber: "all", span: "last50", party: "coop" }).scope, "Co-op, last 50 climbs");
    assert.equal(stat("wins", { climber: "silent", span: "year", party: "solo" }).scope, "Silent, solo, this year");
  });
});

describe("a stat with nothing to stand on", () => {
  test("gold earned needs a climb that kept its history", () => {
    assert.deepEqual(face(stat("goldEarned", { ...EVERYTHING, climber: "silent" })), { tone: "gold", value: "—", unit: "", note: NEEDS });
  });

  test("cards picked needs a climb that kept its card rewards", () => {
    assert.deepEqual(face(stat("cardsPicked", { ...EVERYTHING, climber: "silent" })), { tone: "violet", value: "—", unit: "", note: NEEDS });
  });

  test("bosses and elites beaten need a climb that kept its path", () => {
    const pathless = ctxOf(RUNS.filter((r) => !r.pathByAct));
    assert.equal(pathless.runs.length, 2);
    assert.deepEqual(face(stat("bossesBeaten", EVERYTHING, pathless)), { tone: "win", value: "—", unit: "", note: NEEDS });
    assert.deepEqual(face(stat("elitesBeaten", EVERYTHING, pathless)), { tone: "win", value: "—", unit: "", note: NEEDS });
  });

  test("a path with no boss on it is a real zero", () => {
    assert.deepEqual(face(stat("bossesBeaten", EVERYTHING, ctxOf([RUNS[6]]))), { tone: "win", value: "0", unit: "", note: "in 1 climb" });
  });

  test("a scope that holds no climbs says so rather than asking for saves", () => {
    const nobody = { ...EVERYTHING, climber: "defect" };
    assert.deepEqual(face(stat("climbs", nobody)), { tone: "accent", value: "0", unit: "", note: "0 this week" });
    assert.deepEqual(face(stat("wins", nobody)), { tone: "win", value: "0", unit: "", note: "of 0 climbs" });
    assert.deepEqual(face(stat("winRate", nobody)), { tone: "win", value: "—", unit: "", note: NO_CLIMBS });
    assert.deepEqual(face(stat("streak", nobody)), { tone: "win", value: "0", unit: "", note: "best 0" });
    for (const name of ["bossesBeaten", "elitesBeaten", "goldEarned", "cardsPicked"]) {
      const model = stat(name, nobody);
      assert.deepEqual([model.value, model.unit, model.note], ["—", "", NO_CLIMBS], name);
    }
    assert.equal(stat("goldEarned", nobody).scope, "Defect");
  });

  test("no climbs at all", () => {
    for (const name of Object.keys(STAT_CHOICES)) assert.equal(typeof stat(name, EVERYTHING, ctxOf([])).value, "string", name);
    assert.equal(stat("climbs", EVERYTHING, ctxOf([])).value, "0");
    assert.equal(stat("goldEarned", EVERYTHING, ctxOf([])).note, NO_CLIMBS);
  });
});

describe("what it is given", () => {
  const SCOPES = [EVERYTHING, { climber: "silent", span: "all", party: "all" }, { climber: "all", span: "last50", party: "solo" }, { climber: "ironclad", span: "30d", party: "coop" }];

  test("is never changed", () => {
    const before = JSON.stringify(RUNS);
    const settings = Object.freeze({ stat: "streak", climber: "silent", span: "last50", party: "solo" });
    statModel(CTX, settings);
    for (const name of Object.keys(STAT_CHOICES)) for (const scope of SCOPES) stat(name, scope);
    assert.equal(JSON.stringify(RUNS), before);
    assert.deepEqual(settings, { stat: "streak", climber: "silent", span: "last50", party: "solo" });
  });

  test("gives the same answer every time", () => {
    for (const name of Object.keys(STAT_CHOICES)) for (const scope of SCOPES) assert.deepEqual(stat(name, scope), stat(name, scope), name);
  });

  test("reads dates kept as text like dates", () => {
    const asText = ctxOf(RUNS.map((r) => ({ ...r, endedAt: r.endedAt.toISOString() })));
    for (const name of Object.keys(STAT_CHOICES)) {
      for (const scope of SCOPES) assert.deepEqual(stat(name, scope, asText), stat(name, scope), `${name} ${JSON.stringify(scope)}`);
    }
  });

  test("reads the newest climbs first whatever order they come in", () => {
    const shuffled = ctxOf([RUNS[5], RUNS[2], RUNS[7], RUNS[0], RUNS[4], RUNS[6], RUNS[1], RUNS[3]]);
    for (const name of Object.keys(STAT_CHOICES)) assert.deepEqual(stat(name, EVERYTHING, shuffled), stat(name), name);
  });
});
