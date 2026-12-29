#!/usr/bin/env node
/**
 * Offline checks for what the run page says (lib/run-page-model.js) and how
 * it is drawn (lib/run-page-view.js).
 *
 * Run: node Web/scripts/verify-run-page.mjs   (part of `make preflight`)
 */

import assert from "node:assert/strict";
import { existsSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const WEB = join(dirname(fileURLToPath(import.meta.url)), "..");
const { runPage, nameFromId } = await import(join(WEB, "lib", "run-page-model.js"));
const View = await import(join(WEB, "lib", "run-page-view.js"));
const { cardFaces, cardImg } = await import(join(WEB, "lib", "card-faces.js"));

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
  card: (id) => nameFromId(id.replace(/_ironclad$/, "")),
  cardArt: (id) => ({ src: `/c/${id}.webp`, large: `/l/${id}.webp` }),
  isBasic: (id) => /^(strike|defend)/.test(id),
  relic: (id) => ({ label: nameFromId(id), src: `/r/${id}.webp` }),
  potion: (id) => ({ label: nameFromId(id), src: null }),
  foe: (id) => nameFromId(id),
};
const log = (deck, lost = [], floors = []) => JSON.stringify({ v: 1, d: deck, l: lost, f: floors });
const rowsOf = (entry) => entry.rows.map((r) => `${r.label}: ${r.value}`);

await check("both games' cards come in two sizes, and each names files that exist", () => {
  const one = cardFaces("/assets/sts1/cards/anger.webp?v=2");
  assert.deepEqual(one, { src: "/assets/sts1/cards-small-v1/anger.webp", large: "/assets/sts1/cards/anger.webp?v=2" });
  const two = cardFaces("/assets/sts2/cards/defect_adaptivestrike_plus.webp?v=2");
  assert.deepEqual(two, { src: "/assets/sts2/cards/defect_adaptivestrike_plus.webp?v=2", large: "/assets/sts2/cards-hd-v1/defect_adaptivestrike_plus.webp" });
  for (const src of [...Object.values(one), ...Object.values(two)]) assert.ok(existsSync(join(WEB, src.replace(/\?.*/, ""))), src);
  const [large, small] = ["cards", "cards-small-v1"].map((dir) => readdirSync(join(WEB, "assets", "sts1", dir)).filter((f) => f.endsWith(".webp")).sort());
  assert.deepEqual(small, large, "every card of the first game has both");
  assert.deepEqual(cardFaces(null), { src: null, large: null });
});

await check("a card picture offers each screen its size, and nothing when there is none", () => {
  assert.match(cardImg({ src: "/s.webp", large: "/l.webp" }), /src="\/s\.webp" srcset="\/s\.webp 1x, \/l\.webp 2x"/);
  assert.ok(!cardImg({ src: "/s.webp", large: "/s.webp" }).includes("srcset"));
  assert.equal(cardImg({ src: null, large: null }), "");
  assert.ok(!cardImg({ src: "/s.webp" }, '"><script>').includes("<script>"));
});

await check("the panel over a relic says what it does", () => {
  const html = View.peekHtml({ title: "Burning <Blood>", icon: "/r.webp", sub: "Starter relic", say: "Heal 6 HP." });
  assert.ok(html.includes("Burning &lt;Blood&gt;") && html.includes("Starter relic") && html.includes("Heal 6 HP.") && html.includes('src="/r.webp"'));
  assert.ok(!html.includes("<dl>") && !html.includes("undefined"));
});

await check("a card says when it was picked up, upgraded and enchanted", () => {
  const page = runPage({ log: log([["bash+1", 0, 5], ["inflame", 12, 0, "souls_power", 14], ["poke+1", 7, -1], ["zap+2", 3, [4, 9]]]) }, names);
  assert.deepEqual(page.deck.map(rowsOf), [
    ["Picked up: Starting deck", "Upgraded: Floor 5"],
    ["Picked up: Floor 12", "Enchanted: Soul's Power, floor 14"],
    ["Picked up: Floor 7", "Upgraded: When you got it"],
    ["Picked up: Floor 3", "Upgraded: Floors 4 and 9"],
  ]);
  assert.deepEqual(page.deck.map((c) => [c.label, c.tag]), [["Bash+", "Start"], ["Inflame", "Floor 12"], ["Poke+", "Floor 7"], ["Zap+2", "Floor 3"]]);
});

await check("an upgrade the save cannot place is not given a floor", () => {
  const page = runPage({ log: log([["poke+1", 2], ["poke+1", 4]]) }, names);
  assert.deepEqual(page.deck.map(rowsOf), [["Picked up: Floor 2"], ["Picked up: Floor 4"]]);
});

await check("removed and transformed cards tell where they went", () => {
  const page = runPage({ log: log([["byrd_swoop", 9, 0, 0, 0, "byrdonis_egg"]], [["strike_ironclad", 0, 6, "r"], ["byrdonis_egg", 4, 9, "t", "byrd_swoop"]]) }, names);
  assert.deepEqual(page.lost.map(rowsOf), [["Picked up: Starting deck", "Removed: Floor 6"], ["Picked up: Floor 4", "Became Byrd Swoop: Floor 9"]]);
  assert.deepEqual(rowsOf(page.deck[0]), ["Was Byrdonis Egg: until floor 9"]);
});

await check("a pile tells its copies apart, and basics go last", () => {
  const page = runPage({ log: log([["strike_ironclad", 0], ["strike_ironclad", 0], ["poke", 2], ["poke", 8], ["bash", 0]]) }, names);
  assert.deepEqual(page.stacks.map((c) => [c.label, c.count]), [["Poke", 2], ["Bash", 1], ["Strike", 2]]);
  assert.deepEqual(rowsOf(page.stacks[0]), ["1 copy: Floor 2", "1 copy: Floor 8"]);
  assert.deepEqual(rowsOf(page.stacks[2]), ["Picked up: Starting deck"]);
});

await check("a floor tells its fight, HP, gold, cards, relics and campfire", () => {
  const floors = [
    { h: [52, 80], g: 110, d: 8, H: 2, G: 11, t: 4, w: ["nibbits_weak"], c: ["poke"], p: ["fire_potion"] },
    { h: [52, 87], g: 10, S: 100, M: 7, r: ["vajra"], R: ["anchor"], x: ["strike_ironclad"] },
    { h: [60, 80], g: 10, b: ["smith"], u: ["bash"], w: ["morphic_grove"] },
  ];
  const run = { log: log([["bash", 0]], [], floors), cardPicks: [{ floor: 1, offered: ["poke", "bash+1", "zap"], picked: "poke" }] };
  const page = runPage(run, names, [{ floor: 1, typeLabel: "Enemy" }, { floor: 2, typeLabel: "Merchant" }, { floor: 3, typeLabel: "Event: Morphic Grove" }]);
  assert.deepEqual(rowsOf(page.floors[0]), ["Fight: Nibbits · 4 turns", "HP: 52 / 80 (+2, −8)", "Gold: 110 (+11)", "Cards: Poke", "Passed on: Bash+, Zap", "Potions: Fire Potion"]);
  assert.deepEqual(rowsOf(page.floors[1]), ["HP: 52 / 87", "Max HP: +7", "Gold: 10 (−100)", "Removed: Strike", "Relics: Vajra", "Left behind: Anchor"]);
  assert.deepEqual(rowsOf(page.floors[2]), ["HP: 60 / 80", "Gold: 10", "Upgraded: Bash", "Campfire: Smithed"]);
  assert.deepEqual(page.end, { hp: 60, maxHp: 80, gold: 10 });
});

await check("a run without a history says only what the choices show", () => {
  const page = runPage({ deckAtEnd: ["strike_ironclad", "poke+1"], cardPicks: [{ floor: 3, offered: ["poke", "zap"], picked: "poke" }, { floor: 5, offered: ["zap"], picked: null }] }, names, [{ floor: 3, typeLabel: "Enemy" }, { floor: 5, typeLabel: "Elite" }, { floor: 6, typeLabel: "Rest" }]);
  assert.equal(page.hasHistory, false);
  assert.deepEqual(page.deck.map((c) => [c.label, rowsOf(c)]), [["Strike", []], ["Poke+", ["Chosen: Floor 3"]]]);
  assert.deepEqual(page.floors.map(rowsOf), [["Cards: Poke", "Passed on: Zap"], ["Cards: Skipped", "Passed on: Zap"], []]);
  assert.deepEqual([page.lost, page.end], [[], null]);
});

await check("a card taken from a second reward is not also passed on", () => {
  // Two card rewards on one floor: the parser hands both over as one choice.
  const run = { log: log([["bash", 0]], [], [{ h: [52, 80], g: 110, c: ["poke", "bash"] }]), cardPicks: [{ floor: 1, offered: ["poke", "bash+1", "zap"], picked: "poke" }] };
  assert.deepEqual(rowsOf(runPage(run, names, [{ floor: 1, typeLabel: "Enemy" }]).floors[0]).slice(2), ["Cards: Poke, Bash", "Passed on: Zap"]);
});

await check("a stop that failed says the link still opens, and can be tried again", () => {
  const html = View.shareHtml({ state: "ready", url: "https://app.spirevault.app/r/x", stopFailed: true });
  assert.match(html, /still opens/);
  assert.match(html, /data-rp-share="stop"/);
});

await check("everything from a run is escaped on the page", () => {
  const bad = '<img src=x onerror="alert(1)">';
  const evil = { ...names, card: () => bad, cardArt: () => ({ src: '"><script>', large: null }), relic: () => ({ label: bad, src: bad }) };
  const page = runPage({ log: log([["bash", 0]], [["poke", 1, 2, "r"]], [{ h: [1, 2], g: 3, r: ["vajra"] }]) }, evil, [{ floor: 1, typeLabel: bad }]);
  const html = [View.deckHtml(page, "order"), View.deckHtml(page, "piles"), View.lostHtml(page), View.peekHtml(page.deck[0]), View.peekHtml(page.floors[0]), View.shareHtml({ state: "ready", url: bad })].join("");
  assert.ok(!/<img src=x|<script>/.test(html), "raw markup got through");
});

await check("every card and floor can be reached and read without a mouse", () => {
  const page = runPage({ log: log([["bash+1", 0, 5]], [["poke", 1, 2, "r"]]) }, names);
  const html = View.deckHtml(page, "order") + View.lostHtml(page);
  assert.equal((html.match(/<button[^>]*data-peek=/g) ?? []).length, 2);
  assert.ok(html.includes('aria-label="Bash+, Starting deck · upgraded floor 5"'), html);
});

if (!process.exitCode) console.log(`verify-run-page: all ${passed} checks passed`);
