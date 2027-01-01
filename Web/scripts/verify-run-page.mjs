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
const { pageEntry, runPage, nameFromId, picksOffPath, pileRows } = await import(join(WEB, "lib", "run-page-model.js"));
const { logToLine } = await import(join(WEB, "lib", "run-log-line.js"));
const View = await import(join(WEB, "lib", "run-page-view.js"));
const { deckFit, lostFit } = await import(join(WEB, "lib", "run-page-fit.js"));
const Floor = await import(join(WEB, "lib", "run-floor.js"));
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
  enchant: (id) => ({ label: nameFromId(id), src: `/e/${id}.webp` }),
  foe: (id) => ({ id, label: nameFromId(id), src: `/f/${id}.webp`, width: 320, height: 200 }),
  foesIn: (fight) => ({ nibbits: ["nibbit"], the_kin: ["kin_follower", "kin_priest", "kin_follower"], vantom: ["vantom"] })[fight] ?? [],
};
/** One floor in short: what it is called, who stood there, and each card and item with what became of it. */
const told = (floor) => ({
  is: `${floor.room}: ${floor.name}`, foes: floor.foes.map((foe) => foe.id), cards: floor.cards.map((c) => `${c.mark} ${c.label}${c.count > 1 ? ` x${c.count}` : ""}`),
  items: floor.items.map((item) => `${item.mark} ${item.title}`), rows: rowsOf(floor),
});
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
  assert.deepEqual(page.deck.map((c) => c.label), ["Bash+", "Inflame", "Poke+", "Zap+2"]);
});

await check("what happened to a card reads in floor order", () => {
  const page = runPage({ log: log([["reap+1", 2, 6, "slither", 3], ["poke+1", 4, -1, "sharp", 9], ["zap+1", 2, 5, "sharp"]]) }, names);
  assert.deepEqual(page.deck.map(rowsOf), [
    ["Picked up: Floor 2", "Enchanted: Slither, floor 3", "Upgraded: Floor 6"],
    ["Picked up: Floor 4", "Upgraded: When you got it", "Enchanted: Sharp, floor 9"],
    ["Picked up: Floor 2", "Upgraded: Floor 5", "Enchanted: Sharp"],
  ]);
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
  const page = runPage(run, names, [{ floor: 1, typeLabel: "Enemy", type: "combat", src: "/i.webp" }, { floor: 2, typeLabel: "Merchant", type: "shop" }, { floor: 3, typeLabel: "Unknown", type: "event" }]);
  assert.deepEqual(told(page.floors[0]), { is: "Enemy: Nibbit", foes: ["nibbit"], cards: ["took Poke", "passed Bash+", "passed Zap"], items: ["got Fire Potion"], rows: [] });
  assert.deepEqual(page.floors[0].facts, { turns: 4, hp: 52, maxHp: 80, lost: 8, healed: 2, gold: 110, goldUp: 11, goldDown: 0 });
  assert.deepEqual([page.floors[0].icon, page.floors[0].kind], ["/i.webp", "combat"]);
  assert.deepEqual(told(page.floors[1]), { is: "Merchant: ", foes: [], cards: ["removed Strike"], items: ["got Vajra", "left Anchor"], rows: ["Max HP: +7"] });
  assert.deepEqual(told(page.floors[2]), { is: "Unknown: Morphic Grove", foes: [], cards: ["upgraded Bash+"], items: [], rows: ["Campfire: Smithed"] });
  assert.deepEqual(page.end, { hp: 60, maxHp: 80, gold: 10 });
});

await check("a run without a history says only what the choices show", () => {
  const page = runPage({ deckAtEnd: ["strike_ironclad", "poke+1"], cardPicks: [{ floor: 3, offered: ["poke", "zap"], picked: "poke" }, { floor: 5, offered: ["zap"], picked: null }] }, names, [{ floor: 3, typeLabel: "Enemy" }, { floor: 5, typeLabel: "Elite" }, { floor: 6, typeLabel: "Rest" }]);
  assert.equal(page.hasHistory, false);
  assert.deepEqual(page.deck.map((c) => [c.label, rowsOf(c)]), [["Strike", []], ["Poke+", ["Chosen: Floor 3"]]]);
  assert.deepEqual(page.floors.map((floor) => told(floor).cards), [["took Poke", "passed Zap"], ["passed Zap"], []]);
  assert.deepEqual(page.floors[0].facts.hp, null);
  assert.deepEqual([page.lost, page.end], [[], null]);
});

await check("a card taken from a second reward is not also passed on", () => {
  // Two card rewards on one floor: the parser hands both over as one choice.
  const run = { log: log([["bash", 0]], [], [{ h: [52, 80], g: 110, c: ["poke", "bash"] }]), cardPicks: [{ floor: 1, offered: ["poke", "bash+1", "zap"], picked: "poke" }] };
  assert.deepEqual(told(runPage(run, names, [{ floor: 1, typeLabel: "Enemy" }]).floors[0]).cards, ["took Poke", "took Bash", "passed Zap"]);
});

await check("everyone who stood there is shown, and called by name", () => {
  const at = (enemies, extra = {}) => ({ log: log([["bash", 0]], [], [{ h: [1, 2], g: 0, n: enemies, ...extra }]) });
  const floor = (run, node = {}) => told(runPage(run, names, [{ floor: 1, typeLabel: "Enemy", type: "combat", ...node }]).floors[0]);
  assert.equal(floor(at(["inklet", "inklet", "inklet"])).is, "Enemy: Inklet ×3");
  assert.equal(floor(at(["inklet", "vantom"])).is, "Enemy: Inklet and Vantom");
  assert.equal(floor(at(["axe", "brute", "tracker"], { w: ["ruby_raiders_normal"] })).is, "Enemy: Ruby Raiders", "a crowd goes by the game's word for it");
  assert.equal(floor(at(["axe", "brute", "tracker"])).is, "Enemy: Axe, Brute and Tracker", "and by its names where the save kept no word");
  assert.deepEqual(floor(at(["crusher", "rocket"], { w: ["kaiser_crab_boss"] }), { typeLabel: "Boss: Kaiser Crab", type: "boss" }).foes, ["crusher"], "one body, one picture");
  assert.equal(floor(at(["kin_follower", "kin_priest", "kin_follower"]), { typeLabel: "Boss: The Kin", type: "boss" }).is, "Boss: The Kin");
});

await check("a run from the Steam copy says everything the device that read the save says", () => {
  const text = JSON.stringify({
    v: 1, d: [["bash+1", 0, 2], ["dredge", 2, 0, "steady", 2]], l: [["strike", 0, 2, "r"]], p: ["fire_potion", 0], a: ["overgrowth"],
    f: [{ h: [80, 80], g: 99, w: ["neow"], r: ["vajra"] }, { h: [62, 80], g: 112, G: 13, d: 24, H: 6, t: 4, w: ["inklets_normal"], n: ["inklet", "inklet"], c: ["dredge"], u: ["bash"], x: ["strike"], e: [["dredge", "steady"]], p: ["fire_potion"] }],
  });
  const nodes = [{ floor: 1, typeLabel: "Ancient: Neow", type: "event", room: "neow" }, { floor: 2, typeLabel: "Enemy", type: "combat" }];
  const run = { deckAtEnd: ["bash+1", "dredge"], relics: ["vajra"], cardPicks: [{ floor: 2, offered: ["dredge", "zap"], picked: "dredge" }] };
  const own = runPage({ ...run, log: text }, names, nodes);
  assert.deepEqual(runPage({ ...run, history: logToLine(text) }, names, nodes), own);
  assert.deepEqual(own.end, { hp: 62, maxHp: 80, gold: 112 });
  assert.deepEqual(own.belt.map((potion) => potion?.title ?? null), ["Fire Potion", null]);
  assert.deepEqual(told(own.floors[1]), {
    is: "Enemy: Inklet ×2", foes: ["inklet", "inklet"], cards: ["took Dredge", "upgraded Bash+", "enchanted Dredge", "removed Strike", "passed Zap"], items: ["got Fire Potion"], rows: [],
  });
});

await check("a history cut before the run's last floor does not say how the climber ended", () => {
  const text = JSON.stringify({ v: 1, d: [["bash", 0]], l: [], f: [{ h: [80, 80], g: 99 }, { h: [62, 80], g: 112 }] });
  const nodes = [1, 2, 3].map((floor) => ({ floor, type: "monster", room: null, typeLabel: "Monster" }));
  assert.equal(runPage({ log: text }, names, nodes).end, null);
  assert.deepEqual(runPage({ log: text }, names, nodes.slice(0, 2)).end, { hp: 62, maxHp: 80, gold: 112 });
});

await check("an older copy names the boss and what ended the run, and nobody else", () => {
  const nodes = [{ floor: 1, typeLabel: "Enemy", type: "combat" }, { floor: 2, typeLabel: "Boss: Vantom", type: "boss", room: "vantom_boss" }, { floor: 3, typeLabel: "Enemy", type: "combat" }];
  const seen = (extra) => runPage({ deckAtEnd: ["bash"], ...extra }, names, nodes).floors.map((floor) => told(floor).is);
  assert.deepEqual(seen({ killedBy: "nibbits" }), ["Enemy: ", "Boss: Vantom", "Enemy: Nibbit"]);
  assert.deepEqual(seen({ killedBy: "slimes" }), ["Enemy: ", "Boss: Vantom", "Enemy: Slimes"], "a fight dealt at random keeps its name and shows nobody");
  assert.deepEqual(seen({ killedBy: "nibbits", won: true }), ["Enemy: ", "Boss: Vantom", "Enemy: "]);
});

await check("the HP a run starts with is not healing", () => {
  const healed = (floor, heal) => runPage({ log: log([["bash", 0]], [], [{}, {}].map((f, i) => (i === floor - 1 ? { h: [61, 77], g: 99, H: heal } : { h: [61, 77], g: 99 }))) }, names, [{ floor: 1, typeLabel: "Ancient: Neow" }, { floor: 2, typeLabel: "Rest" }]).floors[floor - 1].facts.healed;
  assert.deepEqual([healed(1, 61), healed(1, 5), healed(2, 61)], [0, 5, 61]);
});

await check("what a floor shows can be asked for by its key", () => {
  const run = { log: log([["bash", 0]], [], [{ h: [52, 80], g: 110, r: ["vajra"] }]), cardPicks: [{ floor: 1, offered: ["poke", "zap"], picked: "poke" }] };
  const page = runPage(run, names, [{ floor: 1, typeLabel: "Enemy" }]);
  assert.deepEqual(["took:1:0", "took:1:1", "took:9:0", "item:1:0", "item:1:4"].map((key) => pageEntry(page, key)).map((entry) => entry?.label ?? entry?.title), ["Poke", "Zap", undefined, "Vajra", undefined]);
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
  const html = [View.deckHtml(page, "order"), View.deckHtml(page, "piles"), View.deckListHtml(page, "lost"), View.peekHtml(page.deck[0]), Floor.floorHtml(page.floors[0]), View.shareHtml({ state: "ready", url: bad })].join("");
  assert.ok(!/<img src=x|<script>/.test(html), "raw markup got through");
});

await check("every card and floor can be reached and read without a mouse", () => {
  const page = runPage({ log: log([["bash+1", 0, 5]], [["poke", 1, 2, "r"]]) }, names);
  const html = View.deckHtml(page, "order") + View.deckListHtml(page, "lost");
  assert.equal((html.match(/<button[^>]*data-peek=/g) ?? []).length, 2);
  assert.ok(html.includes('aria-label="Bash+, Starting deck · upgraded floor 5"'), html);
});

await check("lost copies that went the same way are one entry, in the order they left, with each floor said once", () => {
  const lost = [["strike_ironclad", 0, 7, "r"], ["bash", 0, 18, "r"], ["defend_ironclad", 0, 18, "r"], ["defend_ironclad", 0, 18, "r"], ["strike_ironclad", 8, 18, "r"], ["defend_ironclad", 0, 34, "r"], ["defend_ironclad", 0, 36, "t", "delay"], ["taunt+1", 8, 20, "r"]];
  const page = runPage({ log: log([["bash", 0]], lost) }, names);
  assert.equal(page.lost.length, 8);
  assert.deepEqual(page.lostStacks.map((c) => [c.label, c.count, c.leftOn, c.became]), [
    ["Strike", 2, "Floors 7, 18", ""], ["Bash", 1, "Floor 18", ""], ["Defend", 3, "Floors 18, 34", ""], ["Taunt+", 1, "Floor 20", ""], ["Defend", 1, "Floor 36", "Became Delay"],
  ]);
  assert.deepEqual(page.lostStacks[1].aside, [{ label: "Picked up", value: "Starting deck" }], "pointing at it only adds where it came from");
  assert.deepEqual(page.lostStacks[0].aside, [{ label: "1 copy", value: "Starting deck" }, { label: "1 copy", value: "Floor 8" }]);
  assert.deepEqual(page.lostStacks[2].rows, [{ label: "Picked up", value: "Starting deck" }, { label: "Removed", value: "Floors 18, 34" }], "one line for where the copies came from, one for where they went");
  assert.equal(pageEntry(page, "lost:3").label, "Taunt+");
  assert.deepEqual(pileRows([{ rows: [], line: "" }, { rows: [{ label: "Picked up", value: "Floor 3" }], line: "Floor 3" }]), [{ label: "1 copy", value: "Floor 3" }], "a copy the save says nothing about does not hide the others");
});

await check("the lost cards have their own button, and only in a run that lost some", () => {
  const some = runPage({ log: log([["bash", 0]], [["poke", 1, 2, "r"], ["poke", 1, 9, "r"]]) }, names);
  const none = runPage({ log: log([["bash", 0]]) }, names);
  assert.match(View.deckSwitchHtml(some, "order"), /data-rp-view="lost" aria-pressed="false">Lost<\/button>/);
  assert.doesNotMatch(View.deckSwitchHtml(none, "order"), /lost/i);
  assert.deepEqual(View.deckHead(some, "lost"), { title: "Lost", count: "2 cards" });
  assert.deepEqual(View.deckHead(some, "piles"), { title: "Final deck", count: "1 card" });
  const html = View.deckListHtml(some, "lost");
  assert.match(html, /Poke ×2/);
  assert.match(html, /Floors 2, 9/);
  assert.equal((html.match(/data-peek="lost:/g) ?? []).length, 1);
  assert.match(html, /aria-label="Poke, 2 copies, lost on floors 2, 9"/);
});

await check("the deck's cards are as large as they can be with the whole deck in view", () => {
  const RATIO = 256 / 205;
  for (const room of [90, 140, 184, 230, 300, 420]) {
    for (const width of [960, 1068, 1074]) {
      for (let count = 1; count <= 70; count += 1) {
        const columns = deckFit({ count, width, room });
        if (columns === null) continue;
        const card = (width + 8) / columns - 8;
        const rows = Math.ceil(count / columns);
        assert.ok(card >= 54 && card <= 104.01, `${count} cards, ${room} px: a card is ${card}`);
        assert.ok(rows * card * RATIO + (rows - 1) * 10 <= room + 0.01, `${count} cards do not fit ${room} px`);
      }
    }
  }
  assert.equal(deckFit({ count: 27, width: 1068, room: 240 }), 14, "two full rows");
  assert.equal(deckFit({ count: 5, width: 1068, room: 240 }), 10, "a few cards are not blown up");
  assert.equal(deckFit({ count: 51, width: 1068, room: 90 }), null, "too many for the place: the page scrolls, the cards stay readable");
  assert.equal(deckFit({ count: 0, width: 1068, room: 240 }), null);
});

await check("lost cards shrink to fit, and never under the size that can be read", () => {
  assert.deepEqual(lostFit({ count: 3, width: 1068, room: 184 }), { columns: 3, card: 134 });
  assert.equal(lostFit({ count: 7, width: 1068, room: 299 }).columns, 4);
  assert.ok(lostFit({ count: 7, width: 1068, room: 299 }).card >= 98);
  const twelve = lostFit({ count: 12, width: 1068, room: 261 });
  assert.ok(twelve.card >= 62 && 3 * Math.ceil(twelve.card * 256 / 205) + 24 <= 261, JSON.stringify(twelve));
  assert.deepEqual(lostFit({ count: 20, width: 1068, room: 261 }), { columns: 4, card: 62 });
});

await check("the card picks are only listed when the path does not show their floor", () => {
  const picks = [{ floor: 1, picked: "bash", offered: ["bash", "anger"] }, { floor: 2, picked: null, offered: ["anger"] }];
  const both = runPage({ cardPicks: picks }, names, [{ floor: 1, typeLabel: "Monster" }, { floor: 2, typeLabel: "Monster" }]);
  assert.deepEqual(both.floors.map((f) => told(f).cards), [["took Bash", "passed Anger"], ["passed Anger"]]);
  assert.deepEqual(picksOffPath(both, picks), []);
  assert.deepEqual(picksOffPath(runPage({ cardPicks: picks }, names), picks), picks);
});

if (!process.exitCode) console.log(`verify-run-page: all ${passed} checks passed`);
