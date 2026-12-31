#!/usr/bin/env node
/**
 * Offline checks for win streaks by climber and mode (lib/win-streaks.js) and
 * the Overview's Last run widget (lib/ui/overview/last-run.js).
 *
 * Run: node Web/scripts/verify-win-streaks.mjs   (part of `make preflight`)
 */

import assert from "node:assert/strict";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const WEB = join(dirname(fileURLToPath(import.meta.url)), "..");
const { winStreakBoard, streakBoardHtml } = await import(join(WEB, "lib", "win-streaks.js"));
const { placeOf, stepped, lastRunHtml } = await import(join(WEB, "lib", "ui", "overview", "last-run.js"));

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

/** "ironclad WWL" from day `from`; gameMode is what the save says. */
const line = (character, results, { gameMode = "standard", from = 0, ...rest } = {}) =>
  [...results].map((result, i) => ({ id: `${character}-${gameMode}-${from + i}`, character, gameMode, won: result === "W", wasAbandoned: result === "A", ascension: 0, endedAt: new Date(2026, 0, 1 + from + i), ...rest }));
const look = { name: (c) => c, face: () => "" };

check("best and current are counted per climber", () => {
  const board = winStreakBoard([...line("ironclad", "WWWLWW"), ...line("silent", "LWL")], ["ironclad", "silent", "defect"]);
  assert.deepEqual(board.modes, ["standard"]);
  assert.deepEqual(board.climbers.map((c) => [c.character, c.streaks.standard]), [
    ["ironclad", { best: 3, current: 2, runs: 6 }],
    ["silent", { best: 1, current: 0, runs: 3 }],
    ["defect", { best: 0, current: 0, runs: 0 }],
  ]);
  assert.equal(board.record.standard, 3);
});

check("another climber's loss, or another mode's, does not break a streak", () => {
  const runs = [...line("ironclad", "WW", { from: 0 }), ...line("silent", "L", { from: 2 }), ...line("ironclad", "L", { from: 3, gameMode: "blitz" }), ...line("ironclad", "W", { from: 4 })];
  const board = winStreakBoard(runs);
  const ironclad = board.climbers.find((c) => c.character === "ironclad");
  assert.deepEqual(board.modes, ["standard", "blitz"]);
  assert.equal(ironclad.streaks.standard.best, 3);
  assert.equal(ironclad.streaks.blitz.best, 0);
  assert.equal(board.anyone.standard.best, 2);
});

check("an abandoned run ends a streak; runs in any order count the same", () => {
  const runs = line("regent", "WWAW");
  assert.deepEqual(winStreakBoard([...runs].reverse()).climbers[0].streaks.standard, { best: 2, current: 1, runs: 4 });
});

check("dailies and custom runs are left out", () => {
  const runs = [...line("fool", "W"), ...line("fool", "WW", { from: 1, isCustom: true }), ...line("fool", "WW", { from: 3, gameMode: "daily" })];
  const board = winStreakBoard(runs);
  assert.equal(board.climbers[0].streaks.standard.best, 1);
});

check("the board marks the record and hides climbers never played", () => {
  const html = streakBoardHtml(winStreakBoard([...line("ironclad", "WWWL"), ...line("silent", "WL")], ["ironclad", "silent", "defect"]), look);
  assert.equal((html.match(/is-record/g) ?? []).length, 1);
  assert.ok(!html.includes("defect") && html.includes("Any climber"));
  assert.equal(streakBoardHtml(winStreakBoard([]), look), "");
});

const history = [...line("ironclad", "WLW"), ...line("silent", "L", { from: 3 })].reverse();

check("the Last run widget starts at the newest and walks back", () => {
  const start = { climber: "all", runId: null };
  assert.equal(placeOf(history, start).index, 0);
  const older = stepped(history, start, "older");
  assert.equal(placeOf(history, older).index, 1);
  assert.deepEqual(stepped(history, older, "newer"), start);
  assert.deepEqual(stepped(history, start, "newer"), start);
  let at = start;
  for (let i = 0; i < 9; i++) at = stepped(history, at, "older");
  assert.equal(placeOf(history, at).index, 3);
});

check("it keeps its place when a new run comes in, and follows one climber", () => {
  const at = stepped(history, { climber: "all", runId: null }, "older");
  const more = [...line("fool", "W", { from: 9 }), ...history];
  assert.equal(placeOf(more, at).pool[placeOf(more, at).index].id, history[1].id);
  assert.deepEqual(placeOf(history, { climber: "ironclad", runId: null }).pool.map((r) => r.character), ["ironclad", "ironclad", "ironclad"]);
  assert.equal(placeOf(history, { climber: "defect", runId: null }).climber, "all");
  assert.equal(placeOf([], { climber: "all", runId: null }).index, -1);
});

/** A run as script.js's runGlance hands it over. @param {string} text what every word of it says */
function glanceOf(text) {
  const item = { title: text, icon: text, label: text, src: text, large: text, sub: text, say: text, key: text, id: text };
  const card = { ...item, tag: text, line: text, rows: [{ label: text, value: text }], floor: 3, enchant: { label: text, src: text }, count: 2, rank: 1 };
  const deck = [card, card];
  return {
    id: text, charKey: text, charName: text, face: { src: null, isInked: false, iconHtml: "" }, mode: text, date: text, fate: text, result: text, resultLabel: text,
    board: { game: 2, vitals: [{ kind: "heart", label: text, value: text }], belt: [item, null], relics: Array.from({ length: 9 }, () => item), acts: [{ act: 1, name: text, rooms: [{ floor: 1, src: text, label: text, end: "loss" }] }],
      floors: [{ floor: 1, room: text, name: text, kind: text, icon: text, foes: [{ id: text, label: text, src: text, width: 1, height: 1 }], facts: { turns: 1, hp: 1, maxHp: 2, lost: 0, healed: 0, gold: 1, goldUp: 1, goldDown: 0 },
        cards: [{ ...card, mark: "took" }], items: [{ ...item, mark: "got" }], rows: [{ label: text, value: text }] }] },
    cards: deck, page: { deck, stacks: deck, relics: [item], belt: [item, null], lost: [], floors: [] },
  };
}

check("whoever follows one climber can always get back to everyone", () => {
  const face = { src: null, isInked: false, iconHtml: "" };
  const run = glanceOf("silent");
  const chips = (climber) => lastRunHtml({ run, index: 0, total: 1, climber, climbers: [{ key: "silent", name: "Silent", face }] }, { order: 0, key: "lastRun" });
  assert.ok(chips("silent").includes('data-lr-climber="all"'), "the only known climber played, with a modded one's runs behind the filter");
  assert.ok(!chips("all").includes("data-lr-climber"), "nothing to choose between");
});

check("text from a run is escaped", () => {
  const bad = "<img src=x onerror=alert(1)>";
  const face = { src: null, isInked: false, iconHtml: "" };
  const run = glanceOf(bad);
  const html = lastRunHtml({ run, index: 0, total: 2, climber: "all", isOpen: true, climbers: [{ key: bad, name: bad, face }, { key: "x", name: "x", face }] }, { order: 0, key: "lastRun" });
  assert.ok(!html.includes("<img src=x"), "raw markup got through");
  assert.ok(!streakBoardHtml(winStreakBoard(line(bad, "WW")), look).includes("<img src=x"));
});

check("the whole run opens in place, and a narrow widget can show the rest of the relics", () => {
  const html = (more) => lastRunHtml({ run: glanceOf("Anger"), index: 0, total: 2, climber: "all", climbers: [], ...more }, { order: 0, key: "lastRun" });
  assert.match(html({}), /data-lr-open aria-expanded="false"[^>]*>Path and cards</);
  assert.ok(!html({}).includes("rb-room"), "closed, it draws none of it");
  assert.match(html({ isOpen: true }), /aria-expanded="true"[^>]*>Path and cards</);
  assert.match(html({ isOpen: true }), /data-floor="1" aria-pressed="true"/);
  assert.match(html({ isOpen: true }), /data-peek="lr-card:0"/);
  assert.match(html({}), /data-lr-relics aria-label="Show 2 more relics">\+2</);
  assert.ok(!html({ hasAllRelics: true }).includes("data-lr-relics"));
});

check("a card says its copies, its enchantment and why it is there", () => {
  const html = lastRunHtml({ run: { ...glanceOf("x"), cards: [{ key: "dredge", label: "Dredge", src: "d.webp", large: "d.webp", sub: "Hardest hit in the deck", count: 3, rank: 1, enchant: { label: "Sharp", src: "s.webp" } }] }, index: 0, total: 1, climber: "all", climbers: [] }, { order: 0, key: "lastRun" });
  assert.match(html, /aria-label="Dredge, enchanted with Sharp, Hardest hit in the deck, 3 copies"/);
  assert.match(html, /rp-card-enchant/);
  assert.match(html, />×3</);
});

if (!process.exitCode) console.log(`verify-win-streaks: all ${passed} checks passed`);
