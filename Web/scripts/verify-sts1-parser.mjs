#!/usr/bin/env node
/**
 * Offline checks for reading the first game's saves (lib/sts1-run-parser.js).
 * With --saves <folder> it also reads every real .run file under that folder
 * and says what could not be told from them.
 *
 * Run: node Web/scripts/verify-sts1-parser.mjs   (part of `make preflight`)
 */

import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const WEB = join(dirname(fileURLToPath(import.meta.url)), "..");
const { isSts1Save, isPotionId, parseSts1Run, seedText, slugId } = await import(join(WEB, "lib", "sts1-run-parser.js"));
const { readRunLog } = await import(join(WEB, "lib", "run-log.js"));
const { extractRuns } = await import(join(WEB, "lib", "stats-engine.js"));
const LABELS = JSON.parse(readFileSync(join(WEB, "assets", "sts1", "labels.json"), "utf8"));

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

/** A short Ironclad climb: a fight, a "?" that was a fight, a shop, a fire, an event, a boss and its chest, one more fight. */
const SAVE = Object.freeze({
  play_id: "3a9f48fe-35e3-4a49-b66d-69503226aa23", character_chosen: "IRONCLAD", ascension_level: 3, seed_played: "45488962091",
  victory: false, killed_by: "Gremlin Nob", floor_reached: 8, playtime: 600, timestamp: 1771369759, build_version: "2022-12-18", score: 120,
  is_daily: false, is_trial: false, chose_seed: false, is_endless: false,
  path_per_floor: ["M", "M", "$", "R", "?", "B", null, "E"], path_taken: ["M", "?", "$", "R", "?", "BOSS", "E"],
  current_hp_per_floor: [74, 70, 70, 70, 60, 40, 80, 0], max_hp_per_floor: [80, 80, 80, 80, 80, 80, 87, 87], gold_per_floor: [110, 125, 50, 50, 40, 140, 140, 140],
  relics: ["Burning Blood", "Anchor", "Toxic Egg 2", "Runic Dome"],
  master_deck: ["Strike_R", "Strike_R", "Strike_R", "Strike_R", "Defend_R", "Defend_R", "Defend_R", "Defend_R", "Bash+1", "Uppercut+1", "Go for the Eyes", "Immolate"],
  card_choices: [
    { floor: 1, picked: "Uppercut+1", not_picked: ["Anger", "Clash"] }, { floor: 2, picked: "SKIP", not_picked: ["Warcry"] },
    { floor: 6, picked: "Singing Bowl", not_picked: ["Reaper"] },
  ],
  items_purchased: ["Anchor", "Immolate", "Fire Potion"], item_purchase_floors: [3, 3, 3], items_purged: ["Strike_R"], items_purged_floors: [3],
  campfire_choices: [{ floor: 4, key: "SMITH", data: "Bash" }],
  event_choices: [{ floor: 5, event_name: "N'loth", player_choice: "Traded", damage_taken: 10, relics_obtained: ["Toxic Egg 2"] }],
  relics_obtained: [], boss_relics: [{ picked: "Runic Dome", not_picked: ["Ectoplasm", "Sozu"] }], potions_obtained: [{ floor: 2, key: "SteroidPotion" }],
  damage_taken: [{ floor: 1, damage: 6, enemies: "Cultist", turns: 3 }, { floor: 2, damage: 4, enemies: "2 Louse", turns: 2 }, { floor: 6, damage: 42, enemies: "The Guardian", turns: 9 }, { floor: 8, damage: 80, enemies: "Gremlin Nob", turns: 4 }],
});
const read = (over = {}) => parseSts1Run({ ...SAVE, ...over });

await check("knows a save of the first game from one of the second", () => {
  assert.equal(isSts1Save(SAVE), true);
  assert.equal(isSts1Save({ players: [], map_point_history: [] }), false);
  assert.equal(isSts1Save(null), false);
  assert.equal(parseSts1Run({ character_chosen: "IRONCLAD" }), null);
});

await check("ids become plain slugs", () => {
  assert.deepEqual(["Strike_R", "Go for the Eyes", "J.A.X.", "Toxic Egg 2"].map(slugId), ["strike_r", "go_for_the_eyes", "j_a_x", "toxic_egg_2"]);
});

await check("seeds read the way the game shows them", () => {
  assert.equal(seedText("0"), "0");
  assert.equal(seedText("34"), "Z");
  assert.equal(seedText("35"), "10");
  assert.match(String(seedText("-4502313216837246129")), /^[0-9A-NP-Z]{12,13}$/);
  assert.equal(seedText("abc"), null);
});

await check("the run's own facts", () => {
  const run = read();
  assert.equal(run.id, "s1-3a9f48fe-35e3-4a49-b66d-69503226aa23");
  assert.deepEqual([run.character, run.ascension, run.won, run.floorReached, run.killedBy, run.gameMode, run.wasAbandoned], ["ironclad", 3, false, 8, "gremlin_nob", "standard", false]);
  assert.equal(run.endedAt.getTime() - run.startedAt.getTime(), 600_000);
  assert.deepEqual(run.relics, ["burning_blood", "anchor", "toxic_egg_2", "runic_dome"]);
  assert.equal(run.deckAtEnd.includes("uppercut+1"), true);
});

await check("climbers and ways to play", () => {
  assert.equal(read({ character_chosen: "THE_SILENT" }).character, "silent");
  assert.equal(read({ character_chosen: "WATCHER" }).character, "watcher");
  assert.equal(read({ is_daily: true }).gameMode, "daily");
  assert.equal(read({ chose_seed: true }).gameMode, "custom");
  assert.equal(read({ killed_by: undefined }).wasAbandoned, true);
  assert.equal(read({ victory: true }).killedBy, null);
});

await check("the path: what a ? was, the boss by name, its chest, then the next act", () => {
  const acts = read().pathByAct;
  assert.deepEqual(acts.map((a) => a.nodes.map((n) => `${n.floor}:${n.room}`)), [
    ["1:monster", "2:unknown_monster", "3:shop", "4:rest_site", "5:event", "6:the_guardian_boss", "7:boss_treasure"], ["8:elite"],
  ]);
});

await check("a skipped card or a Singing Bowl is a pass", () => {
  assert.deepEqual(read().cardPicks.map((p) => p.picked), ["uppercut+1", null, null]);
  assert.deepEqual(read().cardPicks[0].offered, ["anger", "clash", "uppercut+1"]);
});

await check("the deck: where each card came from, or nothing where the save does not settle it", () => {
  const { deck, lost } = readRunLog(read().log);
  const of = (id) => deck.filter((c) => c.id === id);
  assert.equal(of("strike_r").length, 4);
  assert.equal(of("strike_r").every((c) => c.isStarter), true);
  assert.deepEqual(of("bash").map((c) => [c.isStarter, c.upgradedOn]), [[true, [4]]]);
  assert.deepEqual(of("uppercut").map((c) => [c.floor, c.cameUpgraded]), [[1, true]]);
  assert.deepEqual(of("immolate").map((c) => c.floor), [3]);
  assert.deepEqual(of("go_for_the_eyes").map((c) => [c.floor, c.isStarter]), [[null, false]]);
  assert.deepEqual(lost.map((c) => [c.id, c.isStarter, c.lostOn, c.how]), [["strike_r", true, 3, "removed"]]);
});

await check("each floor: HP, gold, fights, shop, campfire, event, relics", () => {
  const { floors } = readRunLog(read().log);
  assert.deepEqual([floors[1].hp, floors[1].damage, floors[1].healed, floors[1].goldGained, floors[1].turns], [70, 4, 0, 15, 2]);
  assert.deepEqual(floors[1].foes, ["2 louse_normal"]);
  assert.deepEqual([floors[2].goldSpent, floors[2].relics, floors[2].potions, floors[2].gained, floors[2].removed], [75, ["anchor"], ["fire_potion"], ["immolate"], ["strike_r"]]);
  assert.deepEqual([floors[3].rest, floors[3].upgraded], [["smith"], ["bash"]]);
  assert.deepEqual([floors[4].foes, floors[4].goldLost, floors[4].damage], [["n'loth"], 10, 10]);
  assert.deepEqual([floors[6].relics, floors[6].relicsSkipped, floors[6].maxHpGained], [["runic_dome"], ["ectoplasm", "sozu"], 7]);
});

await check("a shop's cards and potions are told apart by the game's own potions", () => {
  const { floors } = readRunLog(read({ items_purchased: ["Blade Dance", "Spirit Shield", "SneckoOil"], item_purchase_floors: [3, 3, 3] }).log);
  assert.deepEqual([floors[2].gained, floors[2].potions], [["blade_dance", "spirit_shield"], ["sneckooil"]]);
  assert.deepEqual(Object.keys(LABELS.potions).filter((id) => !isPotionId(id)), [], "every potion the game names");
  assert.deepEqual(Object.keys(LABELS.cards).filter(isPotionId), [], "no card is a potion");
});

await check("a run exported from SpireVault comes back whole", async () => {
  const run = parseSts1Run({ ...SAVE, is_daily: true });
  const { runs: [back] } = await extractRuns(JSON.parse(JSON.stringify({ tool: "SpireVault Web", runs: [run] })));
  assert.deepEqual(back, run);
});

await check("an export somebody edited brings in nothing but plain facts", async () => {
  const odd = { ...read(), pathByAct: [{ act: "<b>", nodes: [{ floor: "x", type: "<img>", room: { a: 1 } }, null] }], killedBy: "<script>", modifiers: "none", gameMode: "free text", log: 7, score: "9", extra: "no" };
  const { runs: [back] } = await extractRuns({ runs: [odd] });
  assert.deepEqual(back.pathByAct, [{ act: 1, nodes: [{ floor: 0, type: "img", room: "" }, { floor: 0, type: "", room: "" }] }]);
  assert.deepEqual([back.killedBy, back.modifiers, back.gameMode, "log" in back, back.score, "extra" in back], ["script", [], "standard", false, 0, false]);
});

await check("a damaged file is read as far as it goes", () => {
  const run = parseSts1Run({ character_chosen: "DEFECT", master_deck: [null, "Zap"], path_per_floor: ["M", "??"], relics: "none" });
  assert.equal(run.character, "defect");
  assert.deepEqual(run.deckAtEnd.filter((id) => id !== "null"), ["zap"]);
  assert.deepEqual(run.relics, []);
});

const at = process.argv.indexOf("--saves");
if (at > 0) {
  const root = process.argv[at + 1];
  const files = readdirSync(root, { recursive: true }).map(String).filter((f) => f.endsWith(".run"));
  const saves = files.map((f) => JSON.parse(readFileSync(join(root, f), "utf8")));
  const runs = saves.map(parseSts1Run);
  const cards = runs.flatMap((r) => readRunLog(r?.log)?.deck ?? []);
  const undated = cards.filter((c) => c.floor === null);
  const size = runs.map((r) => (r?.log ?? "").length);
  console.info(`real saves: ${files.length} files, ${runs.filter(Boolean).length} read, ${runs.filter((r) => r?.log).length} with a history (longest ${Math.max(...size)} chars)`);
  console.info(`cards: ${cards.length}, floor not settled for ${undated.length}; ids: ${new Set(runs.map((r) => r.id)).size} unique; bosses: ${[...new Set(runs.flatMap((r) => r.pathByAct.flatMap((a) => a.nodes)).filter((n) => n.type === "boss").map((n) => n.room))].join(", ")}`);
  console.info(`killed by: ${[...new Set(runs.map((r) => r.killedBy).filter(Boolean))].join(", ")}`);
}

if (process.exitCode) process.exit();
console.info(`verify-sts1-parser: all ${passed} checks passed`);
