// Unit tests for Web/lib/ui/overview/foes-model.js: what ends climbs, what
// costs the most HP, and the record against each boss.
// Run: node --test tests/overview/*.test.mjs
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { HP_MIN_FIGHTS, NEMESIS_ROWS, bossModel, fightTally, nemesisModel } from "../../Web/lib/ui/overview/foes-model.js";

const logOf = (floors) => JSON.stringify({ v: 1, d: [], l: [], f: floors });
let serial = 0;

/**
 * A run of three floors: a hallway fight, an elite, the act boss.
 * @param {{ diesTo?: "nibbits"|"phrog_parasite"|"vantom", bossDamage?: number, abandonedAtBoss?: boolean, daysAgo?: number, noLog?: boolean }} [how]
 */
function run({ diesTo, bossDamage = 40, abandonedAtBoss = false, daysAgo = 1, noLog = false } = {}) {
  serial += 1;
  const reach = diesTo === "nibbits" ? 1 : diesTo === "phrog_parasite" ? 2 : 3;
  const nodes = [{ floor: 1, type: "combat" }, { floor: 2, type: "elite" }, { floor: 3, type: "boss", room: "vantom_boss" }].slice(0, reach);
  const floors = [
    { h: [70, 80], d: 10, t: 3, w: ["nibbits_weak"], n: ["nibbit"] },
    { h: [50, 80], d: 20, t: 6, w: ["phrog_parasite_elite"], n: ["phrog_parasite"] },
    { h: [10, 80], d: bossDamage, t: 9, w: ["vantom_boss"], n: ["vantom"] },
  ].slice(0, reach);
  return {
    id: `run${serial}`,
    won: !diesTo && !abandonedAtBoss,
    wasAbandoned: abandonedAtBoss,
    killedBy: diesTo ?? null,
    endedAt: new Date(2026, 11, 31 - daysAgo),
    pathByAct: [{ act: 1, nodes }],
    ...(noLog ? {} : { log: logOf(floors) }),
  };
}

describe("fightTally", () => {
  test("counts meetings, deaths and wins per fight", () => {
    const tally = fightTally([run(), run({ diesTo: "vantom" }), run({ diesTo: "phrog_parasite" })]);
    assert.equal(tally.get("nibbits").met, 3);
    assert.equal(tally.get("nibbits").beaten, 3);
    assert.equal(tally.get("phrog_parasite").met, 3);
    assert.equal(tally.get("phrog_parasite").fatal, 1);
    assert.equal(tally.get("phrog_parasite").beaten, 2);
    assert.equal(tally.get("vantom").met, 2);
    assert.equal(tally.get("vantom").fatal, 1);
    assert.equal(tally.get("vantom").type, "boss");
    assert.equal(tally.get("vantom").act, 1);
  });

  test("quitting in a fight is neither beaten nor fatal", () => {
    const tally = fightTally([run({ abandonedAtBoss: true })]);
    assert.equal(tally.get("vantom").met, 1);
    assert.equal(tally.get("vantom").beaten, 0);
    assert.equal(tally.get("vantom").fatal, 0);
  });
});

describe("records and runs without a floor history", () => {
  // Without its history a run names an elite only when the elite killed it.
  const elitePath = [{ act: 1, nodes: [{ floor: 1, type: "combat" }, { floor: 2, type: "elite" }] }];
  const bareWin = () => ({ id: `bare${(serial += 1)}`, won: true, wasAbandoned: false, killedBy: null, pathByAct: elitePath });
  const bareDeath = () => ({ id: `bare${(serial += 1)}`, won: false, wasAbandoned: false, killedBy: "byrdonis", pathByAct: elitePath });

  test("an elite's record does not keep the defeats and drop the wins", () => {
    const runs = [bareWin(), bareWin(), bareDeath()];
    assert.deepEqual(bossModel(runs, "elite").rows, []);
    assert.equal(fightTally(runs).has("byrdonis"), false);
  });

  test("the defeat still counts for what ends climbs", () => {
    const model = nemesisModel([bareWin(), bareWin(), bareDeath()], "kills");
    assert.deepEqual(model.rows.map((r) => [r.fight, r.fatal, r.met, r.beaten]), [["byrdonis", 1, 0, 0]]);
  });

  test("mixed with runs that kept their history, the rate comes from those alone", () => {
    const runs = [run(), run(), run({ diesTo: "phrog_parasite" }), { ...bareDeath(), killedBy: "phrog_parasite" }];
    const elite = bossModel(runs, "elite").rows[0];
    assert.deepEqual([elite.met, elite.beaten, elite.fatal], [3, 2, 1]);
    assert.equal(nemesisModel(runs, "kills").rows[0].fatal, 2);
  });
});

describe("nemesisModel, what ends climbs", () => {
  const runs = [
    run({ diesTo: "vantom", daysAgo: 5 }),
    run({ diesTo: "vantom", daysAgo: 2 }),
    run({ diesTo: "phrog_parasite" }),
    run(),
    run({ abandonedAtBoss: true }),
  ];
  const model = nemesisModel(runs, "kills");

  test("ranks fights by the climbs they ended", () => {
    assert.deepEqual(model.rows.map((r) => [r.fight, r.fatal]), [["vantom", 2], ["phrog_parasite", 1]]);
  });

  test("counts only climbs that ended in defeat, not wins or quits", () => {
    assert.equal(model.deaths, 3);
    assert.equal(model.rows[0].share, 2 / 3);
  });

  test("lists the runs behind a number, newest first", () => {
    assert.deepEqual(model.rows[0].runIds, [runs[1].id, runs[0].id]);
  });

  test("says how often the fight was met", () => {
    assert.equal(model.rows[0].met, 4);
    assert.equal(model.rows[0].type, "boss");
  });

  test("a run that kept only its killer still counts", () => {
    const bare = { id: "bare", won: false, wasAbandoned: false, killedBy: "queen" };
    const withBare = nemesisModel([bare], "kills");
    assert.deepEqual(withBare.rows.map((r) => [r.fight, r.fatal, r.met]), [["queen", 1, 0]]);
    assert.equal(withBare.hasHistory, false);
  });

  test("never lists more than its rows", () => {
    const many = ["a", "b", "c", "d", "e", "f", "g"].map((killedBy) => ({ id: killedBy, won: false, wasAbandoned: false, killedBy }));
    assert.equal(nemesisModel(many, "kills").rows.length, NEMESIS_ROWS);
  });

  test("an unknown view is the kills view", () => {
    assert.equal(nemesisModel(runs, "nonsense").view, "kills");
  });
});

describe("nemesisModel, what costs the most HP", () => {
  test("waits for enough meetings before averaging", () => {
    const few = Array.from({ length: HP_MIN_FIGHTS - 1 }, () => run());
    assert.deepEqual(nemesisModel(few, "hp").rows, []);
  });

  test("ranks fights by average HP lost", () => {
    const runs = Array.from({ length: HP_MIN_FIGHTS }, (_, i) => run({ bossDamage: 40 + i }));
    const model = nemesisModel(runs, "hp");
    assert.deepEqual(model.rows.map((r) => r.fight), ["vantom", "phrog_parasite", "nibbits"]);
    assert.equal(model.rows[0].avgDamage, 42);
    assert.equal(model.rows[0].damageFights, HP_MIN_FIGHTS, "the average says how many fights it stands on");
    assert.equal(model.hasHistory, true);
  });

  test("runs without a floor history add no damage", () => {
    const runs = Array.from({ length: HP_MIN_FIGHTS }, () => run({ noLog: true }));
    assert.deepEqual(nemesisModel(runs, "hp").rows, []);
  });
});

describe("bossModel", () => {
  const runs = [run(), run(), run({ diesTo: "vantom" }), run({ abandonedAtBoss: true }), run({ diesTo: "phrog_parasite" })];

  test("gives the record against each boss", () => {
    const model = bossModel(runs, "boss");
    assert.equal(model.rows.length, 1);
    const vantom = model.rows[0];
    assert.equal(vantom.met, 4);
    assert.equal(vantom.beaten, 2);
    assert.equal(vantom.fatal, 1);
    assert.equal(vantom.beatRate, 2 / 3);
    assert.equal(vantom.act, 1);
  });

  test("the elite view lists elites only", () => {
    const model = bossModel(runs, "elite");
    assert.deepEqual(model.rows.map((r) => r.fight), ["phrog_parasite"]);
    assert.equal(model.rows[0].met, 5);
    assert.equal(model.rows[0].fatal, 1);
  });

  test("averages wait for enough fights", () => {
    assert.equal(bossModel(runs, "boss").rows[0].avgDamage, null);
    const enough = Array.from({ length: HP_MIN_FIGHTS }, () => run({ bossDamage: 30 }));
    assert.equal(bossModel(enough, "boss").rows[0].avgDamage, 30);
    assert.equal(bossModel(enough, "boss").rows[0].avgTurns, 9);
  });

  test("no runs, no rows", () => {
    assert.deepEqual(bossModel([], "boss").rows, []);
  });
});
