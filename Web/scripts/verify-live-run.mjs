#!/usr/bin/env node
/**
 * Offline checks for the run in progress on Overview (lib/live-run-model.js):
 *
 *   · nothing the game does not show reaches the page, and the page cleans
 *     exactly what the extension cleans (Extension/lib/live.js)
 *   · the act map: rooms, paths, the trail walked, where you are, what is next
 *   · every boss has its drawing, and the map stands evenly on its parchment
 *   · the "From your runs" lines appear only with real numbers behind them
 *   · the small words: names, clocks, ages, ranks
 *
 * Run: node Web/scripts/verify-live-run.mjs   (part of `make preflight`)
 */

import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const WEB = join(dirname(fileURLToPath(import.meta.url)), "..");
const Model = await import(pathToFileURL(join(WEB, "lib", "live-run-model.js")).href);
const View = await import(pathToFileURL(join(WEB, "lib", "live-run-view.js")).href);
const { RUN_HISTORY_ART } = await import(pathToFileURL(join(WEB, "lib", "run-history-icons.js")).href);
const extensionLive = join(WEB, "..", "Extension", "lib", "live.js");
const Ext = existsSync(extensionLive) ? await import(pathToFileURL(extensionLive).href) : null;

let passed = 0;
function check(label, fn) {
  try {
    fn();
    passed++;
  } catch (err) {
    console.error(`\n  FAILED: ${label}\n  ${err.message}\n`);
    process.exitCode = 1;
  }
}

const point = (col, row, type, children = []) => ({ coord: { col, row }, type, children: children.map(([c, r]) => ({ col: c, row: r })) });

/** A small act: start → two rooms → one room each → boss. */
function save(extra = {}) {
  return {
    current_act_index: 0,
    rng: { seed: "SECRET" },
    odds: { x: 1 },
    shared_relic_grab_bag: { relic_id_lists: { rare: ["RELIC.FUTURE"] } },
    visited_map_coords: [{ col: 1, row: 0 }, { col: 0, row: 1 }],
    acts: [
      {
        id: "ACT.OVERGROWTH",
        saved_map: {
          width: 3, height: 3,
          start: point(1, 0, "ancient", [[0, 1], [2, 1]]),
          points: [point(0, 1, "monster", [[0, 2]]), point(2, 1, "elite", [[2, 2]]), point(0, 2, "rest_site"), point(2, 2, "shop")],
          boss: point(1, 3, "boss"),
        },
        rooms: { boss_id: "ENCOUNTER.VANTOM_BOSS", ancient_id: "EVENT.NEOW", elite_encounter_ids: ["ENCOUNTER.NEXT_ELITE"], event_ids: ["EVENT.FUTURE"] },
      },
      { id: "ACT.HIVE", saved_map: { width: 3, height: 3, points: [] }, rooms: { boss_id: "ENCOUNTER.KAISER_CRAB_BOSS" } },
    ],
    players: [{ character_id: "CHARACTER.FOOL", current_hp: 50, max_hp: 77, rng: { seed: "SECRET" }, odds: {}, relic_grab_bag: { relic_id_lists: { common: ["RELIC.FUTURE"] } }, unlock_state: {} }],
    ...extra,
  };
}

// ---- cleaning -------------------------------------------------------------------

check("the page removes everything the game does not show", () => {
  const text = JSON.stringify(Model.sanitizeLiveSave(save()));
  for (const word of ["SECRET", "odds", "relic_grab_bag", "FUTURE", "elite_encounter_ids", "event_ids", "KAISER_CRAB", "unlock_state"]) {
    assert.equal(text.includes(word), false, `${word} must not reach the page`);
  }
  assert.match(text, /VANTOM_BOSS/, "the act's boss stays: the game draws it on the map");
  assert.match(text, /EVENT\.NEOW/, "the act's ancient stays");
});

check("the page and the extension clean the save the same way", () => {
  if (!Ext) return; // the Web folder alone (a stage copy) has no Extension folder
  assert.deepEqual(Model.sanitizeLiveSave(save()), Ext.sanitizeLiveSave(save()));
  assert.deepEqual(Model.sanitizeLiveSave(save({ current_act_index: 1 })), Ext.sanitizeLiveSave(save({ current_act_index: 1 })));
});

check("odd input cleans to nothing", () => {
  assert.equal(Model.sanitizeLiveSave(null), null);
  assert.equal(Model.sanitizeLiveSave("x"), null);
  assert.equal(Model.sanitizeLiveSave([]), null);
});

// ---- the act map ----------------------------------------------------------------

check("the map has every room, with the game's kinds", () => {
  const map = Model.mapModel(Model.sanitizeLiveSave(save()));
  assert.equal(map.nodes.length, 6);
  const kinds = Object.fromEntries(map.nodes.map((n) => [n.id, n.kind]));
  assert.deepEqual(kinds, { "1,0": "start", "0,1": "monster", "2,1": "elite", "0,2": "rest", "2,2": "shop", "1,3": "boss" });
});

check("where you are, what you walked, what is next, what you passed", () => {
  const map = Model.mapModel(Model.sanitizeLiveSave(save()));
  const byId = Object.fromEntries(map.nodes.map((n) => [n.id, n]));
  assert.equal(byId["0,1"].current, true);
  assert.equal(byId["1,0"].visited, true);
  assert.equal(byId["0,2"].next, true, "the monster room leads to the rest site");
  assert.equal(byId["2,1"].passed, true, "the elite on the same row was not taken");
  assert.equal(byId["2,2"].passed, false, "a room ahead is not passed");
  const walked = map.edges.filter((e) => e.walked).map((e) => `${e.from}>${e.to}`);
  assert.deepEqual(walked, ["1,0>0,1"]);
});

check("every room on the top row leads to the boss", () => {
  const map = Model.mapModel(Model.sanitizeLiveSave(save()));
  const toBoss = map.edges.filter((e) => e.to === "1,3").map((e) => e.from).sort();
  assert.deepEqual(toBoss, ["0,2", "2,2"]);
});

/** An act as the game saves it, seven lanes wide, with rooms on the given lanes. @param {number[]} lanes @param {number} rows */
function act(lanes, rows) {
  const points = Array.from({ length: rows - 1 }, (_, i) => lanes.map((col) => point(col, i + 1, "monster", i + 2 < rows ? [[col, i + 2]] : []))).flat();
  return Model.mapModel({ current_act_index: 0, visited_map_coords: [{ col: 3, row: 0 }], acts: [{ id: "ACT.X", saved_map: { width: 7, height: rows, start: point(3, 0, "ancient", lanes.map((col) => [col, 1])), points, boss: point(3, rows, "boss") } }] });
}
const sizeOf = (/** @type {string} */ svg) => /** @type {[number, number]} */ (svg.match(/viewBox="0 0 ([\d.]+) ([\d.]+)"/).slice(1).map(Number));

check("the map is as tall as its roads: one road is a strip, a full act is not", () => {
  const [blitzWide, blitzTall] = sizeOf(View.mapSvg(act([3], 7), "across"));
  const [fullWide, fullTall] = sizeOf(View.mapSvg(act([0, 1, 2, 3, 4, 5, 6], 17), "across"));
  assert.equal(blitzWide, fullWide, "a short act is drawn at the size of a full one, not blown up");
  assert.ok(blitzTall <= 110, `one road is ${blitzTall} tall`);
  assert.ok(fullTall >= 390, `seven lanes are ${fullTall} tall`);
});

check("every picture on the map is inside it, pin and boss too", () => {
  for (const [lanes, rows] of [[[3], 7], [[2, 3], 8], [[0, 3, 6], 17], [[0, 1], 16], [[5, 6], 12]]) {
    const map = act(lanes, rows);
    for (const orientation of ["across", View.phoneOrientation(map)]) {
      const svg = View.mapSvg(map, orientation, { climber: "ironclad", ancient: "neow", bossSrc: "/b.webp" });
      const [wide, tall] = sizeOf(svg);
      for (const [, x, y, w, h] of svg.matchAll(/<image[^>]* x="([-\d.]+)" y="([-\d.]+)" width="([\d.]+)" height="([\d.]+)"/g)) {
        assert.ok(Number(x) >= 0 && Number(y) >= 3 && Number(x) + Number(w) <= wide && Number(y) + Number(h) <= tall, `${orientation}, lanes ${lanes}: a picture at ${x}, ${y} leaves ${wide} x ${tall}`);
      }
    }
  }
});

/** Every boss of the second game (GENERATED from it, with the run history's icons). */
const GAME_BOSSES = Object.keys(RUN_HISTORY_ART.bosses).map((key) => Model.bossSlug(key));

check("every boss has its drawing, and one this app does not know has none", () => {
  assert.ok(GAME_BOSSES.length >= 13, `the game's list has ${GAME_BOSSES.length} bosses`);
  for (const slug of GAME_BOSSES) {
    const src = View.bossArt(slug);
    assert.ok(src, `${slug} has no drawing`);
    const file = readFileSync(new URL(`..${src}`, import.meta.url));
    assert.equal(file.subarray(8, 12).toString(), "WEBP", `${src} is not a picture`);
  }
  assert.equal(View.bossArt("a_boss_from_next_year"), null);
});

/** Where each room's picture stands, in map units. @param {string} svg */
const placesOf = (svg) => [...svg.matchAll(/data-kind="(\w+)".*?<image[^>]* x="([-\d.]+)" y="([-\d.]+)" width="([\d.]+)" height="([\d.]+)"/g)]
  .map(([, kind, x, y, w, h]) => ({ kind, x: Number(x) + Number(w) / 2, y: Number(y) + Number(h) / 2, size: Number(w) }));

check("the ancient and the boss stand as far from their edges, and the road runs through the middle", () => {
  for (const [lanes, rows] of [[[3], 7], [[2, 3], 8], [[0, 3, 6], 17]]) {
    const map = act(lanes, rows);
    for (const orientation of ["across", View.phoneOrientation(map)]) {
      const svg = View.mapSvg(map, orientation, { climber: "ironclad", ancient: "neow", bossSrc: "/b.webp" });
      const [wide, tall] = sizeOf(svg);
      const places = placesOf(svg);
      const start = places.find((p) => p.kind === "start");
      const boss = places.find((p) => p.kind === "boss");
      const isUp = orientation === "up";
      const before = isUp ? tall - start.y - start.size / 2 : start.x - start.size / 2;
      const after = isUp ? boss.y - boss.size / 2 : wide - boss.x - boss.size / 2;
      assert.ok(Math.abs(before - after) < 0.1, `${orientation}, lanes ${lanes}: ${before} by the ancient, ${after} by the boss`);
      if (isUp) continue;
      const lanesAt = places.map((p) => p.y);
      assert.ok(Math.abs(Math.min(...lanesAt) - (tall - Math.max(...lanesAt))) < 0.1, `${orientation}, lanes ${lanes}: as much parchment over the roads as under them`);
    }
  }
});

check("no dots run through a picture", () => {
  for (const [lanes, rows] of [[[3], 7], [[0, 3, 6], 17]]) {
    const map = act(lanes, rows);
    for (const orientation of ["across", View.phoneOrientation(map)]) {
      const svg = View.mapSvg(map, orientation, { climber: "ironclad", ancient: "neow", bossSrc: "/b.webp" });
      const big = placesOf(svg).filter((p) => p.kind === "start" || p.kind === "boss");
      for (const [, x1, y1, x2, y2] of svg.matchAll(/<line[^>]* x1="([-\d.]+)" y1="([-\d.]+)" x2="([-\d.]+)" y2="([-\d.]+)"/g)) {
        for (const [x, y] of [[x1, y1], [x2, y2]]) for (const p of big) {
          assert.ok(Math.hypot(Number(x) - p.x, Number(y) - p.y) > p.size / 2, `${orientation}, lanes ${lanes}: a dot inside the ${p.kind}`);
        }
      }
    }
  }
});

check("your pin stands over the ancient and the boss, never on them, and stays on the parchment", () => {
  for (const [lanes, rows] of [[[3], 7], [[0, 3, 6], 17]]) {
    for (const kind of ["start", "boss"]) {
      const map = act(lanes, rows);
      const standing = { ...map, nodes: map.nodes.map((n) => ({ ...n, current: n.kind === kind })) };
      for (const orientation of ["across", View.phoneOrientation(map)]) {
        const svg = View.mapSvg(standing, orientation, { climber: "ironclad", ancient: "neow", bossSrc: "/b.webp" });
        const spot = placesOf(svg).find((p) => p.kind === kind);
        const pin = /class="lr-pin".*?<image[^>]* y="([-\d.]+)" width="[\d.]+" height="([\d.]+)"/s.exec(svg);
        assert.ok(pin, `${orientation}, at the ${kind}: a pin`);
        assert.ok(Number(pin[1]) >= 3, `${orientation}, at the ${kind}: the pin leaves the map`);
        assert.ok(Number(pin[1]) + Number(pin[2]) <= spot.y - spot.size * 0.469, `${orientation}, at the ${kind}: the pin covers the drawing`);
      }
    }
  }
});

check("a phone draws one road across and a wide act upwards", () => {
  assert.equal(View.phoneOrientation(act([3], 7)), "line");
  assert.equal(View.phoneOrientation(act([0, 3, 6], 17)), "up");
});

check("a save with no map draws no map", () => {
  assert.equal(Model.mapModel({ current_act_index: 0, acts: [{ id: "ACT.X" }] }), null);
  assert.equal(Model.mapModel(null), null);
});

// ---- the lines from your own runs -----------------------------------------------------

const run = (over) => ({ character: "fool", won: false, ascension: 3, floorReached: 10, pathByAct: [{ nodes: [1] }], killedBy: "vantom", gameMode: "standard", ...over });
const ctx = { character: "fool", charName: "The Fool", act: 1, isLadder: (r) => r.gameMode !== "custom", killerName: (id) => (id === "vantom" ? "Vantom" : id) };

check("too few runs: no lines", () => {
  assert.deepEqual(Model.historyLines(Array.from({ length: Model.MIN_RUNS_FOR_LINES - 1 }, () => run()), ctx), []);
});

check("enough runs: act reach, best result and the usual killer, in plain words", () => {
  const runs = [
    ...Array.from({ length: 6 }, () => run()),
    ...Array.from({ length: 3 }, () => run({ pathByAct: [{ nodes: [1] }, { nodes: [1] }], killedBy: "kaiser_crab", floorReached: 30 })),
    run({ won: true, ascension: 2, playTimeSeconds: 3330, pathByAct: [{ nodes: [1] }, { nodes: [1] }, { nodes: [1] }] }),
  ];
  assert.deepEqual(Model.historyLines(runs, ctx), [
    "You reach Act 2 in 40% of your Fool runs.",
    "Your best Fool win is A2; your fastest took 55:30.",
    "Vantom has ended 6 of your Fool runs in Act 1.",
  ]);
});

check("custom runs and other climbers are left out", () => {
  const runs = [...Array.from({ length: 10 }, () => run({ gameMode: "custom" })), ...Array.from({ length: 10 }, () => run({ character: "silent" }))];
  assert.deepEqual(Model.historyLines(runs, ctx), []);
});

check("no wins yet: the furthest floor instead", () => {
  const runs = [...Array.from({ length: 8 }, () => run()), run({ floorReached: 41 })];
  assert.ok(Model.historyLines(runs, ctx).includes("Your furthest Fool run reached floor 41."));
});

// ---- small words -----------------------------------------------------------------------

check("names, clocks and ages", () => {
  assert.equal(Model.shortName("The Fool"), "Fool");
  assert.equal(Model.shortName("Ironclad"), "Ironclad");
  assert.equal(Model.actName("ACT.OVERGROWTH"), "Overgrowth");
  assert.equal(Model.potionName("POTION.WEAK_POTION"), "Weak Potion");
  assert.equal(Model.bossSlug("ENCOUNTER.VANTOM_BOSS"), "vantom");
  assert.equal(Model.ancientSlug("EVENT.NEOW"), "neow");
  assert.equal(Model.clock(428), "7:08");
  assert.equal(Model.clock(4000), "1:06:40");
  assert.equal(Model.agoText(5_000), "just now");
  assert.equal(Model.agoText(14_000), "14 s ago");
  assert.equal(Model.agoText(3 * 60_000), "3 min ago");
  assert.equal(Model.agoText(2 * 3600_000), "2 h ago");
});

check("rank among this climber's runs", () => {
  const runs = [run({ id: "a", floorReached: 40 }), run({ id: "b", floorReached: 30 }), run({ id: "c", floorReached: 20 }), run({ id: "d", floorReached: 10 }), run({ id: "e", floorReached: 5 })];
  assert.equal(Model.rankText(runs[2], runs, { charName: "The Fool", isLadder: () => true }), "Your 3rd-best Fool run");
  assert.equal(Model.rankText(runs[0], runs, { charName: "The Fool", isLadder: () => true }), "Your best Fool run");
  assert.equal(Model.rankText(runs[0], runs.slice(0, 3), { charName: "The Fool", isLadder: () => true }), "", "too few runs to rank");
});

check("which player is you in co-op", () => {
  const quoted = { players: [{ net_id: "76561198000000002" }, { net_id: "76561198000000001" }] };
  assert.equal(Model.localPlayerIndex(quoted, ["76561198000000001"]), 1, "the extension's quoted ids match exactly");
  assert.equal(Model.localPlayerIndex(quoted, ["76561198000000009", "76561198000000002"]), 0, "the next hint is tried");
  assert.equal(Model.localPlayerIndex(quoted, []), 0, "no hint: the first player");
  // eslint-disable-next-line no-loss-of-precision
  const rounded = { players: [{ net_id: 111 }, { net_id: 76561190000000001 }] };
  assert.equal(Model.localPlayerIndex(rounded, ["76561190000000001"]), 1, "an id that lost digits still matches");
  assert.equal(Model.localPlayerIndex({ players: [{ net_id: 1 }] }, ["76561198000000001"]), 0, "solo: the one player");
});

check("the run parser is told which player is you", () => {
  const s = { players: [{ net_id: "76561198000000002" }, { net_id: 1, id: 7 }] };
  const seated = Model.withPlayerIds(s);
  assert.equal(seated.players[0].id, "76561198000000002");
  assert.equal(seated.players[1].id, 7, "an id already there stays");
  assert.equal(s.players[0].id, undefined, "the save itself is not changed");
});

check("the extension keeps every digit of a co-op id", () => {
  if (!Ext) return;
  const text = '{"players":[{"net_id": 76561198000000001,"id":1},{"net_id":76561198000000002}]}';
  const parsed = JSON.parse(Ext.keepBigIds(text));
  assert.deepEqual(parsed.players.map((p) => p.net_id), ["76561198000000001", "76561198000000002"]);
  assert.equal(parsed.players[0].id, 1, "short ids stay numbers");
});

if (!process.exitCode) console.log(`✓ live run checks passed (${passed})`);
