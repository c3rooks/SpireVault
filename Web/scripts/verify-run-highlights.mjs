#!/usr/bin/env node
/**
 * Offline checks for which cards stand for a run (lib/run-highlights.js) and
 * for the run's board (lib/run-board-model.js, lib/run-board.js). The first
 * two decks are a player's own examples of what should have been shown.
 *
 * Run: node Web/scripts/verify-run-highlights.mjs   (part of `make preflight`)
 */

import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const WEB = join(dirname(fileURLToPath(import.meta.url)), "..");
const { runPage, pageEntry, nameFromId } = await import(join(WEB, "lib", "run-page-model.js"));
const { runHighlights } = await import(join(WEB, "lib", "run-highlights.js"));
const { enchantment } = await import(join(WEB, "lib", "enchantments.js"));
const { boardActs, boardVitals } = await import(join(WEB, "lib", "run-board-model.js"));
const { boardHtml, lastFightHtml } = await import(join(WEB, "lib", "run-board.js"));
const View = await import(join(WEB, "lib", "run-page-view.js"));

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

const names = {
  card: nameFromId,
  cardArt: (id, build) => ({ src: `/c/${id}${build ? `-${build}` : ""}.webp`, large: `/l/${id}.webp` }),
  isBasic: (id) => /^(strike|defend)_/.test(id),
  relic: (id) => ({ label: nameFromId(id), src: `/r/${id}.webp` }),
  potion: (id) => ({ label: nameFromId(id), src: `/p/${id}.webp` }),
  enchant: enchantment,
  foe: nameFromId,
};
/** A run whose deck is given as [card, floor, upgrade floor, enchantment]. */
const pageOf = (deck, extra = {}) => runPage({ log: JSON.stringify({ v: 1, d: deck, l: [], f: [], ...extra }) }, names);
const shown = (deck, game = 2, count = 4) => runHighlights(pageOf(deck), game, count).map((c) => c.label);

const DEFENDS = Array.from({ length: 4 }, () => ["defend_necrobinder", 0]);
const DOOM_DECK = [
  ...DEFENDS.slice(1), ["bodyguard+1", 0, 3], ["ascenders_bane", 0], ["end_of_days", 5, 0, "sown"], ["blight_strike", 6], ["putrefy+1", 8, 9], ["defy", 10], ["defy", 12],
  ["bury+1", 14, 20], ["sleight_of_flesh+1", 16, 21], ["sacrifice+1", 18, 22], ["relax+1", 19, 23], ["relax+1", 24, 25], ["friendship", 26], ["deathbringer", 28],
  ["lethality+1", 30, 31], ["reaper_form+1", 33, 34], ["danse_macabre+1", 36, 37], ["defy+1", 38, -1],
];
const OSTY_DECK = [
  ["strike_necrobinder", 0], ...DEFENDS, ["bodyguard+1", 0, 3], ["unleash", 0], ["ascenders_bane", 0], ["sow", 5], ["squeeze+1", 6, 7], ["fetch", 9], ["invoke", 12], ["sic_em", 15],
  ["brightest_flame+1", 18, 20], ["fear+1", 19, 20], ["lethality+1", 21, 22], ["clumsy", 22], ["rattle", 23], ["calcify+1", 24, 25], ["fetch", 31], ["reanimate", 33], ["defy", 35],
  ["defy", 36], ["calcify", 36], ["borrowed_time+1", 38, 39], ["fetch", 43], ["dredge+1", 44, 45, "steady"], ["graveblast", 45],
];

await check("a run won through doom shows the four cards that won it, as they were picked up", () => {
  assert.deepEqual(shown(DOOM_DECK), ["End of Days", "Bury+", "Lethality+", "Reaper Form+"]);
  const five = runHighlights(pageOf(DOOM_DECK), 2, 5);
  assert.equal(five.length, 5);
  assert.deepEqual(five.filter((c) => c.rank <= 4).map((c) => c.label), shown(DOOM_DECK), "with less room the same four stay");
});

await check("the hardest hit, the most copies, the Ancient's card and the enchanted one stand for the other", () => {
  const cards = runHighlights(pageOf(OSTY_DECK), 2, 4);
  assert.deepEqual(cards.map((c) => c.label), ["Squeeze+", "Fetch", "Brightest Flame+", "Dredge+"]);
  assert.deepEqual(cards.map((c) => c.count), [1, 3, 1, 1]);
  assert.deepEqual(cards.map((c) => c.sub), ["Hardest hit in the deck", "3 copies", "Ancient card", ""]);
  assert.equal(cards[3].enchant.label, "Steady");
  assert.deepEqual(cards[1].rows.map((r) => r.value), ["floor 9", "floor 31", "floor 43"].map((f) => f[0].toUpperCase() + f.slice(1)));
});

await check("curses, statuses and plain basics never stand for a run; an enchanted one may", () => {
  assert.deepEqual(shown([...DEFENDS, ["ascenders_bane", 0], ["decay", 12], ["wound", 13]]), []);
  assert.deepEqual(shown([...DEFENDS, ["defend_necrobinder", 0, 0, "nimble"]]), ["Defend Necrobinder"]);
});

await check("a deck full of enchantments still shows what else mattered", () => {
  const deck = [["bury", 2], ["defy", 3, 0, "nimble"], ["sow", 4, 0, "sharp"], ["invoke", 5, 0, "sown"], ["fear", 6, 0, "sharp"], ["brightest_flame", 7]];
  const cards = shown(deck);
  assert.ok(cards.includes("Bury") && cards.includes("Brightest Flame"), cards.join(", "));
});

await check("a card the app has never heard of can fill a place, and nothing breaks", () => {
  assert.deepEqual(shown([["somemod:laser", 2], ["defy", 3]]), ["Somemod:laser", "Defy"]);
});

await check("the first game's cards are chosen the same way", () => {
  const cards = shown([["strike_r", 0], ["bash", 0], ["pommel_strike", 2], ["demon_form", 20], ["bludgeon", 30], ["shrug_it_off", 5], ["clothesline", 6], ["pain", 9]], 1, 3);
  assert.deepEqual(cards.slice(-2), ["Demon Form", "Bludgeon"]);
});

await check("Mad Science shows what was built, and two different ones are not a pile", () => {
  const page = pageOf([["mad_science", 9, 0, 0, 0, 0, 3], ["mad_science", 20, 0, 0, 0, 0, 7]]);
  assert.deepEqual(page.deck.map((c) => c.src), ["/c/mad_science-3.webp", "/c/mad_science-7.webp"]);
  assert.equal(page.stacks.length, 2);
  for (const n of [1, 5, 9]) for (const file of [`${n}`, `${n}_hd`, `${n}_plus`, `${n}_plus_hd`]) assert.ok(existsSync(join(WEB, "assets/sts2/mad-science-v1", `${file}.webp`)), file);
});

await check("an enchanted card carries its mark, and every enchantment has a picture", () => {
  const [card] = pageOf([["bash", 2, 0, "souls_power"]]).deck;
  assert.deepEqual(card.enchant, { label: "Soul's Power", src: "/assets/sts2/enchantments-v1/souls_power.webp" });
  assert.ok(existsSync(join(WEB, card.enchant.src)));
  assert.equal(pageOf([["bash", 2]]).deck[0].enchant, null);
});

await check("the belt tells what was left in it, slot by slot, and stays away when the save did not say", () => {
  const page = pageOf([["bash", 0]], { p: ["fire_potion", 0, "energy_potion"] });
  assert.deepEqual(page.belt.map((slot) => slot?.title ?? null), ["Fire Potion", null, "Energy Potion"]);
  assert.equal(pageOf([["bash", 0]]).belt, null);
});

const room = (floor, type, key) => ({ floor, type, ...(key ? { room: key } : {}) });
const roomArt = (node) => ({ src: `/i/${node.room ?? node.type}.webp`, label: node.room ?? node.type });
const threeActs = (bosses) => bosses.map((boss, i) => ({ act: i + 1, nodes: [room(i * 2 + 1, "combat"), room(i * 2 + 2, "boss", boss)] }));

await check("acts carry the game's own names: from the save, or from the boss, or a plain number", () => {
  const nameOf = (bosses, acts = [], game = 2) => boardActs(threeActs(bosses), { game, actNames: acts, result: "win", roomArt }).map((act) => act.name);
  assert.deepEqual(nameOf(["vantom_boss", "queen_boss"], ["underdocks", "hive"]), ["Underdocks", "Hive"]);
  assert.deepEqual(nameOf(["soul_fysh_boss", "kaiser_crab_boss", "queen_boss"]), ["Underdocks", "Hive", "Glory"]);
  assert.deepEqual(nameOf(["the_kin_boss"]), ["Overgrowth"]);
  assert.deepEqual(nameOf(["boss", "boss"]), ["Act 1", "Hive"]);
  assert.deepEqual(nameOf(["a", "b", "c", "d"], [], 1), ["Exordium", "The City", "The Beyond", "The Ending"]);
});

await check("only the room where a run ended is marked, and a win is not", () => {
  const marks = (result) => boardActs(threeActs(["a", "b"]), { game: 2, actNames: [], result, roomArt }).flatMap((act) => act.rooms.map((r) => r.end));
  assert.deepEqual(marks("loss"), ["", "", "", "loss"]);
  assert.deepEqual(marks("abandon"), ["", "", "", "abandon"]);
  assert.deepEqual(marks("win"), ["", "", "", ""]);
});

await check("the line along the top: HP and gold where the save tells them, the time as the game writes it", () => {
  const run = { floorReached: 49, playTimeSeconds: 2119 };
  const say = (vitals) => vitals.map((v) => `${v.kind} ${v.value}`);
  assert.deepEqual(say(boardVitals(run, { hp: 43, maxHp: 72, gold: 44 })), ["heart 43/72", "gold 44", "floor 49", "clock 35:19"]);
  assert.deepEqual(say(boardVitals({ floorReached: 7, playTimeSeconds: 3725 }, null)), ["floor 7", "clock 1:02:05"]);
  assert.deepEqual(say(boardVitals({ floorReached: null, playTimeSeconds: 0 }, null)), []);
});

await check("a card's mark shows on its tile, a highlight says why it is there, and every key opens its panel", () => {
  const page = pageOf([["dredge+1", 44, 45, "steady"], ["squeeze", 6]], { p: ["fire_potion", 0] });
  const html = View.deckListHtml(page, "order", "lr-");
  assert.match(html, /data-peek="lr-card:0"/);
  assert.match(html, /<img class="rp-card-enchant" src="\/assets\/sts2\/enchantments-v1\/steady\.webp"/);
  assert.equal((html.match(/rp-card-enchant/g) ?? []).length, 1);
  const squeeze = runHighlights(page, 2, 4).find((card) => card.id === "squeeze");
  assert.match(View.peekHtml(squeeze), /Hardest hit in the deck/);
  assert.equal(pageEntry(page, "belt:0").title, "Fire Potion");
  assert.equal(pageEntry(page, "belt:1") ?? null, null);
  assert.equal(pageEntry(page, "card:1").label, "Squeeze");
  assert.equal(pageEntry(page, "nothing:1") ?? null, null);
});

await check("nothing is written under a deck card, and the panel over one never draws it again or says twice what its group says", () => {
  const page = pageOf([["squeeze", 6], ["squeeze", 0]]);
  assert.equal(View.deckListHtml(page, "order", "lr-").replace(/<[^>]+>/g, " ").trim(), "");
  const [picked] = page.deck;
  assert.match(View.peekHtml(picked), /class="rp-peek-art"|rp-peek-art/, "on a phone the card is too small to read, so the panel draws it");
  const beside = View.peekHtml(picked, { isCardShown: true });
  assert.ok(!beside.includes("<img") && !beside.includes(picked.label), beside);
  assert.match(beside, /Picked up/);
  const offered = { ...picked, rows: [], sub: "Passed", mark: "passed" };
  assert.equal(View.peekHtml(offered, { isCardShown: true }), "", "the group it stands in says it was passed");
});

await check("the cards of a floor stand in groups, and each group is named once", () => {
  const card = (/** @type {string} */ mark) => ({ label: "Zap", src: "/c/zap.webp", large: "/c/zap.webp", rows: [], mark, count: 1, sub: mark });
  const floorOf = (/** @type {string[]} */ marks) => ({
    floor: 2, room: "Merchant", name: "Merchant", kind: "shop", icon: "/i.webp", foes: [],
    facts: { turns: 0, hp: 10, maxHp: 80, lost: 0, healed: 0, gold: 99, goldUp: 0, goldDown: 0 }, cards: marks.map(card), items: [], rows: [],
  });
  const marks = [...Array(3).fill("took"), "removed", ...Array(4).fill("passed")];
  const html = boardHtml({ game: 2, vitals: [], belt: null, acts: boardActs(threeActs(["vantom_boss"]), { game: 2, actNames: [], result: "loss", roomArt }), relics: [], floors: [floorOf(marks)] }, { peek: "lr-" });
  const labels = [...html.matchAll(/<p class="rf-mark"[^>]*>([^<]+)</g)].map(([, label]) => label);
  assert.deepEqual(labels, ["Took", "Removed", "Passed"]);
  assert.equal((html.match(/rp-card-face/g) ?? []).length, marks.length, "every card is there");
});

await check("the board is icons with spoken names: no legend, no counts, no floor numbers on show", () => {
  const acts = boardActs(threeActs(["vantom_boss"]), { game: 2, actNames: [], result: "loss", roomArt });
  const html = boardHtml({ game: 2, vitals: [{ kind: "heart", label: "HP", value: "0/72" }], belt: [{ title: "Fire <Potion>", icon: "/p/f.webp" }, null], acts, relics: [{ title: "Anchor", icon: "/r/a.webp" }], floors: [] }, { peek: "" });
  assert.match(html, /data-floor="2" aria-pressed="true" aria-label="Floor 2, vantom_boss, the run ended here"/);
  assert.match(html, /data-floor="1" aria-pressed="false"/);
  assert.match(html, /data-peek="relic:0"/);
  assert.match(html, /data-peek="belt:0"/);
  assert.ok(html.includes("Fire &lt;Potion&gt;") && !html.includes("<Potion>"));
  assert.match(html, /1 empty/);
  const words = html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
  assert.equal(words, "HP 0/72 Overgrowth");
});

await check("the floor the run ended on stands open beside a short path, and under a long one", () => {
  const card = { label: "Zap", src: "/c/zap.webp", large: "/c/zap.webp", rows: [], mark: "took", count: 1, sub: "Took it" };
  const floors = [{
    floor: 2, room: "Boss", name: "Vantom", kind: "boss", icon: null, foes: [{ id: "vantom", label: "Vantom", src: "/f/vantom.webp", width: 320, height: 200 }],
    facts: { turns: 1, hp: 10, maxHp: 80, lost: 30, healed: 0, gold: 99, goldUp: 0, goldDown: 0 }, cards: [card], items: [{ title: "Fire Potion", icon: "/p/f.webp", mark: "used", rows: [] }], rows: [],
  }];
  const draw = (acts, peek) => boardHtml({ game: 2, vitals: [], belt: null, acts, relics: [], floors }, { peek });
  const short = draw(boardActs(threeActs(["vantom_boss"]), { game: 2, actNames: [], result: "loss", roomArt }), "lr-");
  assert.ok(!short.includes("rb-belt") && !short.includes("rb-relics"));
  assert.match(short, /class="rb-walk is-short"/);
  assert.match(short, /data-shows="2"/);
  assert.match(short, /<img src="\/f\/vantom\.webp" alt="Vantom"[^>]* width="320" height="200"/);
  assert.match(short, /data-peek="lr-took:2:0" aria-label="Zap, Took it"/);
  assert.match(short, /data-peek="lr-item:2:0"/);
  assert.equal(short.slice(short.indexOf("rf-text")).replace(/^[^>]*>/, "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim(), "Floor 2 Boss Vantom HP 10/80 \u221230 Turns 1 turn Used Fire Potion Took");
  const long = draw([{ act: 1, name: "Overgrowth", rooms: Array.from({ length: 17 }, (_, i) => ({ floor: i + 1, src: "/i.webp", label: "Enemy", end: "" })) }], "");
  assert.match(long, /class="rb-walk" data-walk style="--rb-most:17"/);
  assert.ok(!long.includes("data-walk-panel"), "a floor nobody knows opens nothing");
});

await check("beside the run's name stands whoever the last fight was against, and nobody where there is no picture", () => {
  const floor = (n, foes) => ({ floor: n, room: "Boss", name: "Queen", kind: "boss", icon: "/i.webp", foes, facts: { turns: 1, hp: 1, maxHp: 80, lost: 0, healed: 0, gold: 0, goldUp: 0, goldDown: 0 }, cards: [], items: [], rows: [] });
  const queen = { id: "queen", label: "Queen", src: "/f/queen.webp", width: 200, height: 320 };
  const html = lastFightHtml({ floors: [floor(1, []), floor(2, [queen])] });
  assert.match(html, /^<div class="rf-last" data-kind="boss"><div class="rf-scene" data-foes="1"><div class="rf-foes"><img src="\/f\/queen\.webp" alt="Queen"/);
  assert.equal(lastFightHtml({ floors: [floor(1, [queen]), floor(2, [])] }), "", "the run ended in a room without a fight");
  assert.equal(lastFightHtml({ floors: [floor(1, [{ ...queen, src: null }])] }), "");
  assert.equal(lastFightHtml({ floors: [] }), "");
  assert.ok(!html.includes("max-height"), "a full-size picture is free to fill its place");
  assert.match(lastFightHtml({ floors: [floor(1, [{ ...queen, width: 230, height: 207 }])] }), /style="max-height:103px"/, "a small one is never drawn past half its file");
});

if (process.exitCode !== 1) console.log(`verify-run-highlights: all ${passed} checks passed`);
