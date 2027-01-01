/**
 * The floors of short runs in the Overview's Last run. A Blitz act is five to
 * eight rooms, so its floor stands beside the path, in less room than anywhere
 * else: that is where pictures were squeezed over the words and cards were cut
 * off (reported 2026-12-31). The sample runs have no act that short, so this
 * brings its own, with every kind of floor that went wrong.
 *
 * A group of scripts/verify-ui-next.mjs (`--only short`).
 */

import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

/** Beside the path from 1366 up, over the page at 1180 and 768, under the path on a phone. */
const WIDTHS = Object.freeze([1728, 1440, 1366, 1180, 768, 390]);
const STARTED_AT = 1_777_000_000;
/** On a narrower card not even the picture can be made out. */
const SMALLEST_CARD = 44;

export const card = (/** @type {string} */ id) => ({ id: `CARD.${id}` });
const offer = (/** @type {string[]} */ took, /** @type {string[]} */ passed) => [
  ...took.map((id) => ({ card: card(id), was_picked: true })), ...passed.map((id) => ({ card: card(id), was_picked: false })),
];

/** One floor as the game writes it. @param {string} type @param {string} model @param {{ foes?: string[], stats?: object }} [more] */
export const floor = (type, model, { foes = [], stats = {} } = {}) => ({
  map_point_type: type,
  rooms: [{ model_id: model, room_type: type, monster_ids: foes.map((id) => `MONSTER.${id}`), turns_taken: foes.length ? 4 : 0 }],
  player_stats: [{ current_hp: 46, max_hp: 80, current_gold: 112, damage_taken: foes.length ? 26 : 0, hp_healed: 6, card_choices: [], relic_choices: [], ...stats }],
});

const NEOW = floor("ancient", "EVENT.NEOW", { stats: { card_choices: offer(["INFLAME", "ANGER", "BASH"], ["CLEAVE", "ARMAMENTS", "HEADBUTT", "TWIN_STRIKE", "POMMEL_STRIKE", "SHRUG_IT_OFF", "TRUE_GRIT"]), cards_gained: ["INFLAME", "ANGER", "BASH"].map(card) } });
const SLIMES = floor("monster", "ENCOUNTER.SLIMES_WEAK", { foes: ["LEAF_SLIME_M", "LEAF_SLIME_M", "TWIG_SLIME_S"], stats: { card_choices: offer(["TREMBLE"], ["CLASH", "STOMP"]), cards_gained: [card("TREMBLE")] } });
const PAIR = floor("monster", "ENCOUNTER.SHRINKER_BEETLE_WEAK", { foes: ["SHRINKER_BEETLE", "FUZZY_WURM_CRAWLER"], stats: { gold_gained: 14, card_choices: offer(["SPITE"], ["CLASH", "STOMP"]), cards_gained: [card("SPITE")], potion_used: ["POTION.FIRE_POTION"] } });
const SHOP = floor("shop", "NONE.NONE", { stats: { gold_spent: 200, cards_gained: ["PYRE", "DOMINATE", "ANGER"].map(card), cards_removed: [card("STRIKE_IRONCLAD")], card_choices: offer(["PYRE", "DOMINATE", "ANGER"], ["CLEAVE", "HEADBUTT", "ARMAMENTS", "UPPERCUT"]) } });
const ELITE = floor("elite", "ENCOUNTER.PHROG_PARASITE_ELITE", { foes: ["PHROG_PARASITE", "WRIGGLER"], stats: {
  relic_choices: [{ choice: "RELIC.ANCHOR", was_picked: true }, { choice: "RELIC.LANTERN", was_picked: true }], potion_used: ["POTION.ATTACK_POTION", "POTION.CURE_ALL"],
  card_choices: offer(["UPPERCUT"], ["STOMP", "CLASH"]), cards_gained: [card("UPPERCUT")],
} });
const REST = floor("rest_site", "NONE.NONE", { stats: { upgraded_cards: [card("BASH")], rest_site_choices: ["SMITH"] } });

/** @param {number} n how many runs came before it @param {object[][]} acts */
export const blitz = (n, acts) => ({
  schema_version: 9, build_id: "v0.113.0", game_mode: "blitz", platform_type: "steam", seed: `SHORT${n}`, start_time: STARTED_AT + n * 3600, run_time: 900, ascension: 4, modifiers: [],
  win: false, was_abandoned: false, killed_by_encounter: "ENCOUNTER.PHROG_PARASITE_ELITE", killed_by_event: "NONE.NONE", acts: ["ACT.OVERGROWTH", "ACT.HIVE", "ACT.GLORY"].slice(0, acts.length), map_point_history: acts,
  players: [{ id: 1, character: "CHARACTER.IRONCLAD", max_potion_slot_count: 3, potions: [], relics: [{ id: "RELIC.BURNING_BLOOD", floor_added_to_deck: 1 }],
    deck: [...Array(5).fill("STRIKE_IRONCLAD"), ...Array(4).fill("DEFEND_IRONCLAD"), "BASH", "INFLAME", "ANGER", "PYRE"].map((id) => ({ ...card(id), floor_added_to_deck: 1 })) }],
});

const RUNS = Object.freeze([
  blitz(1, [[NEOW, SLIMES, PAIR, SHOP, REST, ELITE, SHOP, ELITE], [SLIMES, ELITE, SHOP, PAIR, REST, SLIMES], [PAIR, SHOP, ELITE]]),
  blitz(2, [[NEOW, SLIMES, PAIR, SHOP, ELITE]]),
]);

/** A folder of these runs, as the game lays it out. @param {ReadonlyArray<{ start_time: number }>} runs @returns {{ pick: string, remove: () => void }} */
export function runFolder(runs) {
  const root = mkdtempSync(join(tmpdir(), "short-runs-"));
  const pick = join(root, "history");
  mkdirSync(pick);
  for (const run of runs) writeFileSync(join(pick, `${run.start_time}.run`), JSON.stringify(run));
  return { pick, remove: () => rmSync(root, { recursive: true, force: true }) };
}

/**
 * Presses every room of the run in Last run and measures what opens.
 * @param {number} smallest @returns {{ floors: number, faults: string[] }}
 */
function readFloors(smallest) {
  const walk = document.querySelector("#overview-body .v-lr .rb-walk");
  const faults = [];
  const rooms = [...walk.querySelectorAll(".rb-room")];
  const rects = (/** @type {Element} */ el, /** @type {string} */ s) => [...el.querySelectorAll(s)].map((found) => found.getBoundingClientRect()).filter((r) => r.width > 0);
  const meet = (x, y) => x.left < y.right - 1 && y.left < x.right - 1 && x.top < y.bottom - 1 && y.top < x.bottom - 1;
  for (const room of rooms) {
    if (room.getAttribute("aria-pressed") !== "true" || !walk.dataset.open) room.click();
    const panel = walk.querySelector(".rf");
    const box = panel.getBoundingClientRect();
    const isIn = (r) => r.left >= box.left - 1 && r.right <= box.right + 1 && r.top >= box.top - 1 && r.bottom <= box.bottom + 1;
    const [words, pictures, cards, labels] = [".rf-where, .rf-name, .rf-facts > div, .rf-items li", ".rf-scene img", ".rf-group li", ".rf-mark"].map((s) => rects(panel, s));
    const place = walk.querySelector(".rb-panel");
    const isBeside = walk.classList.contains("is-short") && getComputedStyle(place).position === "relative" && place.offsetLeft > 0;
    const named = labels.length && [...panel.querySelectorAll(".rf-mark")].map((el) => el.textContent);
    const wrong = [
      box.width === 0 && "did not open",
      pictures.length === 0 && "has no picture",
      pictures.some((x) => words.some((y) => meet(x, y))) && "a picture lies over the words",
      pictures.some((x) => x.width < 30 || !isIn(x)) && "a picture is squeezed or cut off",
      cards.some((x) => !isIn(x)) && "cards are cut off",
      cards.some((x) => x.width < smallest) && `cards are ${Math.round(Math.min(...cards.map((x) => x.width)))} px wide`,
      cards.some((x) => words.some((y) => meet(x, y))) && "a card lies over the words",
      labels.some((x, i) => labels.some((y, j) => j > i && meet(x, y))) && "two labels touch",
      named && new Set(named).size !== named.length && `says ${named.join(", ")}`,
      words.some((x) => !isIn(x)) && "words are cut off",
      box.right > innerWidth + 1 && "runs off the page",
      isBeside && box.height > place.getBoundingClientRect().height + 1 && `is ${Math.round(box.height)} px tall, its place ${place.offsetHeight}`,
    ].filter(Boolean);
    if (wrong.length) faults.push(`floor ${room.dataset.floor}: ${wrong.join(", ")}`);
  }
  return { floors: rooms.length, faults };
}

/** What is written in the deck, and what the panel over its first card holds. */
const deckWords = () => [...document.querySelectorAll("#overview-body .v-lr .rp-deck li")].map((li) => li.innerText.trim()).filter(Boolean);
function openPanel() {
  const panel = document.querySelector(".rp-peek:not([hidden])");
  return { hasCard: panel.querySelector(".rp-peek-art") !== null, says: panel.innerText.replace(/\s+/g, " ").trim() };
}

/** @param {import("playwright").Browser} browser @param {{ open: Function, check: Function }} tools */
export async function runShortRuns(browser, { open, check }) {
  const folder = runFolder(RUNS);
  const { context, page, errors } = await open(browser, "/?ui=next");
  const lastRun = page.locator("#overview-body .v-lr");
  try {
    await page.setInputFiles("#history-folder-input", folder.pick);
    await page.waitForFunction((total) => document.querySelector("#overview-body .v-lr-nav")?.textContent.includes(`of ${total}`), RUNS.length, { timeout: 15_000 });
    const more = lastRun.locator(".v-btn").filter({ hasText: "Path and cards" });
    if (await more.getAttribute("aria-expanded") !== "true") await more.click();

    for (const width of WIDTHS) {
      await check(`short runs (${width}px): every floor in Last run fits its place, nothing over its words, nothing squeezed or cut, each group named once`, async () => {
        await page.setViewportSize({ width, height: 1000 });
        for (const [i, run] of [...RUNS].reverse().entries()) {
          if (i > 0) await lastRun.locator('[data-lr-step="older"]').click();
          await lastRun.locator(".rb-walk.is-short").waitFor();
          const { floors, faults } = await page.evaluate(readFloors, SMALLEST_CARD);
          assert.equal(floors, run.map_point_history.flat().length);
          assert.deepEqual(faults, []);
        }
        assert.deepEqual(await page.evaluate(deckWords), [], "words under the deck's cards");
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "the page scrolls sideways");
        await lastRun.locator('[data-lr-step="newer"]').click();
      });
    }

    await check("short runs: pointing at a card says where it came from, and only a press shows it large", async () => {
      await page.setViewportSize({ width: 1440, height: 1000 });
      await lastRun.locator('.rp-deck [data-peek]').first().hover();
      await page.waitForSelector(".rp-peek:not([hidden])");
      const panel = await page.evaluate(openPanel);
      assert.equal(panel.hasCard, false);
      assert.match(panel.says, /^Picked up /);
      await lastRun.locator('.rp-deck [data-peek]').first().click();
      assert.equal((await page.evaluate(openPanel)).hasCard, true);
      await page.keyboard.press("Escape");
    });
    await check("short runs: no errors on the page", async () => assert.deepEqual(errors, []));
  } finally {
    await context.close();
    folder.remove();
  }
}
