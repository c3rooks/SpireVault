#!/usr/bin/env node
/**
 * Offline checks for a run's history (lib/run-log.js): when each card was
 * picked up, upgraded and enchanted, which cards left the deck, and what
 * happened on every floor.
 *
 *   · floors are stated only when the save settles them; never guessed
 *   · starter cards say "starting deck", not "floor 1"
 *   · the co-op reader keeps to the local player's side
 *   · the text is small, and anything malformed reads back as nothing
 *
 * With SV_SAVES=<folder of .run files> it also reads real saves.
 * Run: node Web/scripts/verify-run-log.mjs   (part of `make preflight`)
 */

import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const WEB = join(dirname(fileURLToPath(import.meta.url)), "..");
const Log = await import(join(WEB, "lib", "run-log.js"));
const Line = await import(join(WEB, "lib", "run-log-line.js"));
const { parseSTS2Run } = await import(join(WEB, "lib", "sts2-run-parser.js"));

let passed = 0;
async function check(label, fn) {
  try {
    await fn();
    passed++;
  } catch (err) {
    console.error(`\n  FAILED: ${label}\n  ${err.message}\n`);
    process.exitCode = 1;
  }
}

const card = (id, floor, extra = {}) => ({ id: `CARD.${id}`, floor_added_to_deck: floor, ...extra });
const point = (stats = {}, room = {}) => ({ rooms: [{ room_type: "monster", ...room }], player_stats: [{ player_id: 1, current_hp: 60, max_hp: 80, current_gold: 99, ...stats }] });
const save = (deck, points, extra = {}) => ({
  start_time: 1790000000, run_time: 1800, win: true, ascension: 3, seed: "ABC", schema_version: 9, game_mode: "standard",
  players: [{ id: 1, character: "CHARACTER.IRONCLAD", deck, relics: [] }],
  map_point_history: [points],
  ...extra,
});
const historyOf = (obj) => Log.readRunLog(parseSTS2Run(obj, "x.run").log);

await check("starter cards are the starting deck, a floor 1 reward is floor 1", () => {
  const h = historyOf(save([card("STRIKE_IRONCLAD", 1), card("SETUP_STRIKE", 1)], [point({ cards_gained: [{ id: "CARD.SETUP_STRIKE" }] })]));
  assert.deepEqual(h.deck.map((c) => [c.id, c.floor, c.isStarter]), [["strike_ironclad", 0, true], ["setup_strike", 1, false]]);
});

await check("a deck reads in pickup order whatever order the save lists it", () => {
  const h = historyOf(save([card("C", 3), card("A", 1), card("B", 2)], [point(), point(), point()]));
  assert.deepEqual(h.deck.map((c) => c.id), ["a", "b", "c"]);
});

await check("the belt keeps its slots, the acts their names, and Mad Science what it was built as", () => {
  const built = (type, rider) => card("MAD_SCIENCE", 9, { props: { ints: [{ name: "TinkerTimeType", value: type }, { name: "TinkerTimeRider", value: rider }] } });
  const run = save([built(3, 7), card("BASH", 1)], [point()], { acts: ["ACT.UNDERDOCKS", "ACT.HIVE", "ACT.GLORY"] });
  const side = { ...run.players[0], max_potion_slot_count: 3, potions: [{ id: "POTION.FIRE_POTION", slot_index: 2 }] };
  const h = historyOf({ ...run, players: [side] });
  assert.deepEqual(h.belt, [null, null, "fire_potion"]);
  assert.deepEqual(h.acts, ["underdocks", "hive", "glory"]);
  assert.deepEqual(h.deck.map((c) => [c.id, c.build]), [["bash", 0], ["mad_science", 7]]);
});

await check("a save that says nothing about the belt or the acts leaves them unknown, not empty", () => {
  const h = historyOf(save([card("BASH", 1)], [point()]));
  assert.deepEqual([h.belt, h.acts], [null, []]);
  const old = Log.readRunLog(JSON.stringify({ v: 1, d: [["bash", 0]], l: [], f: [] }));
  assert.deepEqual([old.belt, old.acts, old.deck[0].build], [null, [], 0]);
  const junk = Log.readRunLog(JSON.stringify({ v: 1, d: [["bash", 0, 0, 0, 0, 0, 99]], l: [], f: [], p: "x", a: [4, "<b>"] }));
  assert.deepEqual([junk.belt, junk.acts, junk.deck[0].build], [null, [], 0]);
});

await check("one upgraded copy, one upgrade: the floor is stated", () => {
  const h = historyOf(save([card("BASH", 1, { current_upgrade_level: 1 })], [point(), point({ upgraded_cards: ["CARD.BASH"] })]));
  assert.deepEqual(h.deck[0].upgradedOn, [2]);
  assert.equal(h.deck[0].cameUpgraded, false);
});

await check("an upgraded card with no upgrade in the save came upgraded", () => {
  const h = historyOf(save([card("BASH", 2, { current_upgrade_level: 1 })], [point({ upgraded_cards: ["CARD.BASH"] }), point()]));
  assert.deepEqual(h.deck[0].upgradedOn, []);
  assert.equal(h.deck[0].cameUpgraded, true);
});

await check("identical copies share their upgrades in order", () => {
  const deck = [card("STRIKE", 1, { current_upgrade_level: 1 }), card("STRIKE", 1, { current_upgrade_level: 1 }), card("STRIKE", 1)];
  const h = historyOf(save(deck, [point(), point({ upgraded_cards: ["CARD.STRIKE"] }), point({ upgraded_cards: ["CARD.STRIKE"] })]));
  assert.deepEqual(h.deck.filter((c) => c.level > 0).map((c) => c.upgradedOn), [[2], [3]]);
});

await check("copies the save cannot tell apart get no floor rather than a guess", () => {
  const deck = [card("POKE", 1, { current_upgrade_level: 1 }), card("POKE", 2, { current_upgrade_level: 1 })];
  const h = historyOf(save(deck, [point(), point(), point({ upgraded_cards: ["CARD.POKE"] }), point({ upgraded_cards: ["CARD.POKE"] })]));
  assert.deepEqual(h.deck.map((c) => [c.level, c.upgradedOn, c.cameUpgraded]), [[1, [], false], [1, [], false]]);
});

await check("copies picked up apart are told apart when the floors allow only one answer", () => {
  const deck = [card("POKE", 1, { current_upgrade_level: 1 }), card("POKE", 3, { current_upgrade_level: 1 })];
  const h = historyOf(save(deck, [point(), point({ upgraded_cards: ["CARD.POKE"] }), point(), point({ upgraded_cards: ["CARD.POKE"] })]));
  assert.deepEqual(h.deck.map((c) => c.upgradedOn), [[2], [4]]);
});

await check("enchantments carry their name and floor", () => {
  const ench = { enchantment: { id: "ENCHANTMENT.SOWN", amount: 1 } };
  const h = historyOf(save([card("INFLAME", 2, ench)], [point(), point(), point({ cards_enchanted: [{ card: card("INFLAME", 2, ench), enchantment: "ENCHANTMENT.SOWN" }] })]));
  assert.deepEqual(h.deck[0].enchantment, { id: "sown", floor: 3 });
});

await check("removed and transformed cards are kept, with both floors", () => {
  const h = historyOf(save([card("BYRD_SWOOP", 3)], [point(), point({ cards_removed: [card("STRIKE_IRONCLAD", 1)] }), point({ cards_transformed: [{ original_card: card("BYRDONIS_EGG", 2), final_card: card("BYRD_SWOOP", 3) }] })]));
  assert.deepEqual(h.lost, [
    { id: "strike_ironclad", level: 0, floor: 0, isStarter: true, lostOn: 2, how: "removed", into: null },
    { id: "byrdonis_egg", level: 0, floor: 2, isStarter: false, lostOn: 3, how: "transformed", into: "byrd_swoop" },
  ]);
  assert.equal(h.deck[0].from, "byrdonis_egg");
});

await check("a floor says what happened there", () => {
  const h = historyOf(save([], [point({
    damage_taken: 8, hp_healed: 6, gold_gained: 11, gold_spent: 100, max_hp_gained: 7,
    relic_choices: [{ choice: "RELIC.VAJRA", was_picked: true }, { choice: "RELIC.ANCHOR", was_picked: false }], bought_relics: ["RELIC.NUNCHAKU"],
    potion_choices: [{ choice: "POTION.FIRE_POTION", was_picked: true }], potion_used: ["POTION.BLOCK_POTION"],
    rest_site_choices: ["SMITH"], cards_gained: [{ id: "CARD.POKE" }], upgraded_cards: ["CARD.BASH"],
  }, { model_id: "ENCOUNTER.NIBBITS_WEAK", turns_taken: 4 })]));
  assert.deepEqual(h.floors[0], {
    hp: 60, maxHp: 80, gold: 99, damage: 8, healed: 6, goldGained: 11, goldSpent: 100, goldLost: 0, maxHpGained: 7, maxHpLost: 0, turns: 4,
    foes: ["nibbits_weak"], enemies: [], gained: ["poke"], upgraded: ["bash"], removed: [], transformed: [], enchanted: [],
    relics: ["vajra", "nunchaku"], relicsSkipped: ["anchor"], relicsLost: [], potions: ["fire_potion"], potionsUsed: ["block_potion"], rest: ["smith"],
  });
});

await check("a relic both bought and listed as a choice is counted once", () => {
  const h = historyOf(save([], [point({ relic_choices: [{ choice: "RELIC.VAJRA", was_picked: true }], bought_relics: ["RELIC.VAJRA"] })]));
  assert.deepEqual(h.floors[0].relics, ["vajra"]);
});

await check("co-op reads the local player's side", () => {
  const mine = "76561198000000043", theirs = "76561198000004177";
  const obj = {
    ...save([], []),
    players: [{ id: theirs, character: "CHARACTER.IRONCLAD", deck: [card("BASH", 1)], relics: [] }, { id: mine, character: "CHARACTER.SILENT", deck: [card("SURVIVOR", 1)], relics: [] }],
    map_point_history: [[{ rooms: [{ room_type: "monster" }], player_stats: [{ player_id: theirs, current_hp: 1, max_hp: 80 }, { player_id: mine, current_hp: 55, max_hp: 70, cards_removed: [card("STRIKE_SILENT", 1)] }] }]],
  };
  const h = Log.readRunLog(parseSTS2Run(obj, "x.run", { ownerIds: [mine] }).log);
  assert.equal(h.floors[0].hp, 55);
  assert.deepEqual([h.deck[0].id, h.lost[0].id], ["survivor", "strike_silent"]);
});

await check("a fight names every enemy that stood there", () => {
  const h = historyOf(save([], [point({}, { model_id: "ENCOUNTER.INKLETS_NORMAL", monster_ids: ["MONSTER.INKLET", "MONSTER.INKLET", "MONSTER.INKLET"], turns_taken: 4 }), point({}, { room_type: "shop", monster_ids: [] })]));
  assert.deepEqual(h.floors.map((f) => f.enemies), [["inklet", "inklet", "inklet"], []]);
  assert.deepEqual(h.floors[0].foes, ["inklets_normal"], "and the fight keeps its own name");
});

// ---- the same history in one short line, for the Steam copy (lib/run-log-line.js) ----

/** Everything a run can hold: starters, a transform, an upgrade on two floors, an enchantment, a belt with a gap. */
const FULL_LOG = JSON.stringify({
  v: 1,
  d: [["strike_fool", 0], ["bash+2", 0, [3, 9]], ["dredge+1", 4, -1, "steady", 5], ["abundance", 6, 0, "imbued", 7, "dowsing"], ["mad_science", 8, 0, 0, 0, 0, 4], ["mymod:big card", -1]],
  l: [["dowsing", 1, 6, "t", "abundance"], ["strike_fool", 0, 7, "r"]],
  f: [
    { h: [80, 80], g: 99, w: ["neow"], r: ["vajra"] },
    { h: [62, 80], g: 112, d: 24, H: 6, G: 13, t: 4, w: ["inklets_normal"], n: ["inklet", "inklet"], c: ["poke"], p: ["fire_potion"], P: ["block_potion"], R: ["anchor"], Q: ["cursed_key"], b: ["smith"], u: ["bash"], x: ["strike_fool"], f: [["dowsing", "abundance"]], e: [["dredge", "steady"], ["bash", "sharp"]] },
    { g: 5, S: 107, L: 2, M: 5, m: 1 },
    { h: [85, 85] },
  ],
  p: ["fire_potion", 0, "block_potion"],
  a: ["overgrowth", "hive"],
});

await check("the line for the Steam copy says exactly what the device's own history says", () => {
  const line = Line.logToLine(FULL_LOG);
  assert.ok(line.length < FULL_LOG.length * 0.7, `${line.length} of ${FULL_LOG.length}`);
  assert.deepEqual(Line.historyFromLine(line), Log.readRunLog(FULL_LOG));
  assert.ok(line.startsWith("1|strike_fool/;bash+2//3,9;") || line.startsWith("1|strike_fool/"), line.slice(0, 40));
});

await check("health is there, and most health is written only where it changes", () => {
  const line = Line.logToLine(FULL_LOG);
  assert.ok(line.includes("|h80,80/g99/wneow/rvajra;h62/g112/"), line);
  assert.deepEqual(Line.historyFromLine(line).floors.map((f) => [f.hp, f.maxHp]), [[80, 80], [62, 80], [null, null], [85, 85]]);
});

await check("an empty belt reads as empty, a belt the save did not tell as not known", () => {
  const beltOf = (extra) => Line.historyFromLine(Line.logToLine(JSON.stringify({ v: 1, d: [["bash", 0]], l: [], f: [], ...extra }))).belt;
  assert.deepEqual(beltOf({ p: [0, 0] }), [null, null]);
  assert.deepEqual(beltOf({ p: [0] }), [null]);
  assert.equal(beltOf({}), null);
});

await check("a line that is not one reads back as nothing", () => {
  const good = Line.logToLine(FULL_LOG);
  for (const bad of [undefined, null, "", 7, "1", "1|bash/", `2${good.slice(1)}`, `${good}|`, good.replace("inklet", "<b>"), good.padEnd(Line.MAX_LINE_CHARS + 1, "x")]) assert.equal(Line.historyFromLine(bad), null, String(bad).slice(0, 20));
  assert.equal(Line.logToLine(undefined), undefined);
  assert.equal(Line.logToLine(JSON.stringify({ v: 1, d: [["b\u00e4sh", 0]], l: [], f: [] })), undefined);
});

await check("a line too long keeps the whole deck and whole floors only", () => {
  const floors = Array.from({ length: 400 }, () => ({ h: [50, 80], g: 99, t: 3, d: 4, n: ["phrog_parasite", "phrog_parasite"] }));
  const line = Line.logToLine(JSON.stringify({ v: 1, d: [["bash", 0]], l: [], f: floors }));
  const back = Line.historyFromLine(line);
  assert.ok(line.length <= Line.MAX_LINE_CHARS && back.floors.length > 50 && back.floors.length < 400);
  assert.deepEqual([back.deck.length, back.floors.at(-1).enemies.length, back.floors.at(-1).maxHp], [1, 2, 80]);
});

await check("a run with nothing to tell has no history", () => {
  const obj = save([], []);
  assert.equal(parseSTS2Run(obj, "x.run").log, undefined);
});

await check("anything malformed reads back as nothing", () => {
  for (const bad of [undefined, null, "", "{", "[]", "{}", '{"v":2,"d":[],"l":[],"f":[]}', '{"v":1,"d":{},"l":[],"f":[]}', "x".repeat(Log.MAX_LOG_CHARS + 1), 7, {}]) assert.equal(Log.readRunLog(bad), null);
  const odd = Log.readRunLog('{"v":1,"d":[["bash",2,"x"],[7],["a".b]],"l":[],"f":[]}');
  assert.equal(odd, null);
  const partly = Log.readRunLog('{"v":1,"d":[["bash",2],[7,1],["<img onerror=x>",3],["ok",-4]],"l":[["a",1,2,"q"]],"f":[{"h":["x",2],"c":["fine",9]}]}');
  assert.deepEqual(partly.deck.map((c) => c.id), ["bash"]);
  assert.deepEqual(partly.lost, []);
  assert.deepEqual([partly.floors[0].hp, partly.floors[0].gained], [null, ["fine"]]);
});

if (process.env.SV_SAVES && existsSync(process.env.SV_SAVES)) {
  await check("real saves: every deck card is there, no floor is out of range, and the text stays small", () => {
    const files = readdirSync(process.env.SV_SAVES).filter((f) => f.endsWith(".run"));
    let longest = 0, total = 0, lines = 0, upgraded = 0, dated = 0, came = 0, lost = 0;
    for (const f of files) {
      const obj = JSON.parse(readFileSync(join(process.env.SV_SAVES, f), "utf8"));
      const run = parseSTS2Run(obj, f);
      const h = Log.readRunLog(run.log);
      assert.ok(h, `${f} has a history`);
      assert.equal(h.deck.length, run.deckAtEnd.length, `${f} deck size`);
      assert.deepEqual(h.deck.map((c) => (c.level ? `${c.id}+${c.level}` : c.id)).sort(), [...run.deckAtEnd].sort(), `${f} deck`);
      assert.equal(h.floors.length, run.floorReached, `${f} floors`);
      for (const c of h.deck) {
        assert.ok(c.floor >= 0 && c.floor <= run.floorReached);
        for (const u of c.upgradedOn) assert.ok(u >= c.floor && u <= run.floorReached);
        if (c.level) { upgraded++; if (c.upgradedOn.length) dated++; else if (c.cameUpgraded) came++; }
      }
      lost += h.lost.length;
      assert.deepEqual(Line.historyFromLine(run.history), h, `${f}: the Steam copy's line says the same`);
      lines += run.history.length;
      longest = Math.max(longest, run.log.length); total += run.log.length;
    }
    console.log(`  real saves: ${files.length} runs, history text ${Math.round(total / files.length)} chars on average, ${longest} at most, ${Math.round(lines / files.length)} as the Steam copy's line; ${upgraded} upgraded cards: ${dated} dated, ${came} came upgraded, ${upgraded - dated - came} not settled by the save; ${lost} cards lost`);
    assert.ok(longest < Log.MAX_LOG_CHARS / 2);
  });
}

if (!process.exitCode) console.log(`verify-run-log: all ${passed} checks passed`);
