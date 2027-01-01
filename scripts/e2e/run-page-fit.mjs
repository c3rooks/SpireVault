// The run page on one screen: on a computer a whole run stands in the window
// with nothing under its deck, the cards it lost have their own button, and
// the arrows stay under the pointer from one run to the next. Walked through
// the sample runs, in both looks, and on a phone.

import assert from "node:assert/strict";
import { blitz, card, floor, runFolder } from "./short-runs.mjs";

const WINDOWS = Object.freeze([
  { ui: "next", width: 1440, height: 900 }, { ui: "next", width: 1440, height: 790 },
  { ui: "next", width: 1920, height: 950 }, { ui: "classic", width: 1440, height: 900 },
]);
/** Sample runs to go through in each window. */
const STEPS = 40;
/** A run that lost five cards in four ways, on three floors. No sample run lost more than one. */
const SLIMMED = blitz(1, [[
  floor("monster", "ENCOUNTER.SLIMES_WEAK", { foes: ["LEAF_SLIME_M"] }),
  floor("shop", "NONE.NONE", { stats: { gold_spent: 75, cards_removed: [card("STRIKE_IRONCLAD")] } }),
  floor("unknown", "EVENT.NEOW", { stats: { cards_transformed: [{ original_card: card("DEFEND_IRONCLAD"), final_card: card("PERFECTED_STRIKE") }], cards_removed: [card("STRIKE_IRONCLAD"), card("DEFEND_IRONCLAD")] } }),
  floor("shop", "NONE.NONE", { stats: { gold_spent: 100, cards_removed: [card("BASH")] } }),
]]);
/** What its Lost view says, one entry for each card. */
const SLIMMED_SAYS = Object.freeze(["Strike ×2 Floors 2, 3", "Defend Floor 3", "Defend Floor 3 Became Perfected Strike", "Bash Floor 4"]);
/** Times to open the same address again: what arrives first differs from one to the next. */
const REFRESHES = 2;
/** The least a card may measure, lib/run-page-fit.js: under it the page scrolls instead. */
const SMALLEST = Object.freeze({ deck: 54, lost: 62 });

/** Steps through the open run's list and reads every page. @param {{ steps: number, smallest: typeof SMALLEST }} options */
async function walkRuns({ steps, smallest }) {
  const q = (/** @type {string} */ s) => document.querySelector(`#run-detail-modal ${s}`);
  const box = (/** @type {Element} */ el) => el.getBoundingClientRect();
  const body = q("#run-detail-body");
  const faults = [];
  let [runs, fitted, withLost, most] = [0, 0, 0, 0];
  const stand = () => [q(".modal-run-detail"), q('[data-rp-step="older"]')].map((el) => Math.round(box(el).top)).join("/");
  const first = stand();
  for (let i = 0; i < steps; i += 1) {
    const say = (/** @type {string} */ text) => faults.push(`run ${q(".rp-nav-place").textContent}: ${text}`);
    const view = (/** @type {string} */ isLost) => {
      const list = q("[data-rp-deck-slot] > ul");
      const share = box(q('[data-action="share-from-detail"]').parentElement);
      const isFitted = list.classList.contains("is-fitted");
      const cards = [...list.querySelectorAll(".rp-card-face")].map(box);
      const over = body.scrollHeight - body.clientHeight;
      const least = isLost ? smallest.lost : smallest.deck;
      if (isFitted && Math.min(...cards.map((c) => c.width)) < least - 0.5) say(`${isLost ? "lost " : ""}cards ${Math.min(...cards.map((c) => c.width)).toFixed(1)} px wide`);
      const isSmallest = isLost && cards[0].width <= least + 0.5;
      if (isFitted && !isSmallest && over > 1) say(`${isLost ? "Lost" : "the deck"} has ${over} px to scroll`);
      if (isFitted && !isSmallest && Math.max(...cards.map((c) => c.bottom)) > share.top) say(`a ${isLost ? "lost card" : "card"} is under the buttons`);
      return isFitted;
    };
    runs += 1;
    if (stand() !== first) say(`the window or the arrow moved (${first} to ${stand()})`);
    if (view(false)) fitted += 1;
    if (/Card picks by floor|Lost along the way/.test(body.innerText)) say("something stands under the deck");
    const lost = q('[data-rp-view="lost"]');
    if (lost) {
      withLost += 1;
      const at = Math.round(box(lost).top);
      lost.click();
      view(true);
      const entries = [...body.querySelectorAll(".rp-lost li")];
      most = Math.max(most, entries.length);
      if (Math.round(box(lost).top) !== at) say("the button moved when pressed");
      if (q("[data-rp-deck-title]").textContent !== "Lost") say("the heading did not follow");
      for (const entry of entries) {
        const [card, words] = [entry.querySelector(".rp-card-face"), entry.querySelector(".rp-lost-say")];
        if (!/^Floors? [\d, ]+$/.test(words.children[1].textContent)) say(`reads "${words.innerText}"`);
        if (box(card).right > box(words).left) say("a card lies over its words");
        if (words.scrollWidth > words.clientWidth + 1 || box(words).height > box(entry).height + 1) say(`"${words.innerText}" is cut`);
      }
      q('[data-rp-view="order"]').click();
      if (q("[data-rp-deck-title]").textContent !== "Final deck") say("the heading did not come back");
    }
    const older = q('[data-rp-step="older"]');
    if (older.disabled) break;
    older.click();
  }
  return { runs, fitted, withLost, most, faults: faults.slice(0, 8) };
}

/** @param {import("playwright").Page} page @param {string} ui */
async function openNewest(page, ui) {
  if (ui === "next") await page.waitForSelector("#overview-body .v-lr");
  await page.locator('.tab[data-tab="runs"], [data-tab="runs"]').first().click();
  await page.locator('.tab-panel[data-tab="runs"] [data-run-id]').first().click();
  await page.waitForSelector("#run-detail-modal:not([hidden]) .rb");
}

/** @param {import("playwright").Browser} browser @param {{ open: Function, check: Function }} tools */
export async function runRunPageFit(browser, { open, check }) {
  for (const { ui, width, height } of WINDOWS) {
    await check(`run page (${ui}, ${width} x ${height}): whole runs in the window, lost cards behind their button, nothing moves under the pointer`, async () => {
      const { context, page, errors } = await open(browser, `/?ui=${ui}`, { viewport: { width, height } });
      try {
        await openNewest(page, ui);
        const seen = await page.evaluate(walkRuns, { steps: STEPS, smallest: SMALLEST });
        assert.deepEqual(seen.faults, []);
        assert.equal(seen.runs, STEPS);
        assert.ok(seen.withLost > 5, `only ${seen.withLost} runs lost cards`);
        assert.ok(seen.fitted >= STEPS * 0.9, `only ${seen.fitted} of ${STEPS} decks fit`);
        assert.deepEqual(errors, []);
      } finally {
        await context.close();
      }
    });
  }

  await check("run page: opening the link strip or a smaller window draws the deck again to fit", async () => {
    const { context, page } = await open(browser, "/?ui=next");
    try {
      await openNewest(page, "next");
      const left = () => page.evaluate(() => { const body = document.getElementById("run-detail-body"); return body.scrollHeight - body.clientHeight; });
      const settles = () => page.waitForFunction(() => { const body = document.getElementById("run-detail-body"); return body.scrollHeight - body.clientHeight <= 1; }, null, { timeout: 2_000 }).catch(() => null);
      await page.locator('[data-action="copy-run-link"]').click();
      await page.waitForSelector("[data-run-share]:not([hidden])");
      await settles();
      assert.ok(await left() <= 1, `${await left()} px to scroll with the strip open`);
      await page.setViewportSize({ width: 1280, height: 800 });
      await settles();
      assert.ok(await left() <= 1, `${await left()} px to scroll in a smaller window`);
    } finally {
      await context.close();
    }
  });

  for (const ui of ["next", "classic"]) {
    await check(`run page (${ui}): refreshing with a run open draws it in the same look, with every name and picture`, async () => {
      const { context, page, errors } = await open(browser, `/?ui=${ui}`);
      try {
        await openNewest(page, ui);
        const drawn = () => page.evaluate(() => {
          const q = (/** @type {string} */ s) => document.querySelector(`#run-detail-modal ${s}`);
          return { isNew: q(".v-rd") !== null, blank: document.querySelectorAll("#run-detail-modal .rp-card-blank").length, first: q('[data-peek="card:0"]').getAttribute("aria-label"), isFitted: q(".is-fitted") !== null };
        });
        const before = await drawn();
        assert.deepEqual([before.isNew, before.blank, before.isFitted], [ui === "next", 0, true]);
        // The look and the names come late, as on a slow line.
        await page.route(/\/lib\/ui\/index\.js|manifest[^/]*\.json/, async (route) => { await new Promise((r) => { setTimeout(r, 400); }); await route.continue(); });
        for (let i = 0; i < REFRESHES; i += 1) {
          await page.reload();
          await page.waitForSelector("#run-detail-modal:not([hidden]) .rb");
          assert.deepEqual(await drawn(), before);
        }
        assert.deepEqual(errors, []);
      } finally {
        await context.close();
      }
    });
  }

  for (const ui of ["next", "classic"]) {
    await check(`run page (${ui}, phone): Lost is a full-size button and its cards fit the screen`, async () => {
      const { context, page, errors } = await open(browser, `/?ui=${ui}`, { viewport: { width: 375, height: 812 }, hasTouch: true, isMobile: true });
      const folder = runFolder([SLIMMED]);
      try {
        await page.setInputFiles("#history-folder-input", folder.pick);
        await page.locator('.tab[data-tab="runs"], [data-tab="runs"]').first().click();
        await page.waitForFunction(() => document.querySelectorAll('.tab-panel[data-tab="runs"] [data-run-id].run-row').length === 1, null, { timeout: 15_000 });
        await page.locator('.tab-panel[data-tab="runs"] [data-run-id]').first().click();
        await page.waitForSelector("#run-detail-modal:not([hidden]) .rb");
        await page.locator('#run-detail-modal [data-rp-view="lost"]').click();
        const seen = await page.evaluate(() => {
          const q = (/** @type {string} */ s) => document.querySelector(`#run-detail-modal ${s}`);
          const body = q("#run-detail-body");
          const buttons = [...document.querySelectorAll("#run-detail-modal .rp-switch button")].map((b) => b.getBoundingClientRect());
          const words = [...document.querySelectorAll(".rp-lost-say")];
          return {
            says: words.map((w) => w.innerText.replace(/\s+/g, " ").trim()), smallest: Math.min(...buttons.map((b) => b.height)), isOneRow: new Set(buttons.map((b) => Math.round(b.top))).size === 1,
            isWide: body.scrollWidth > body.clientWidth + 1, cut: words.filter((w) => w.scrollWidth > w.clientWidth + 1).map((w) => w.innerText), isFitted: q(".is-fitted") !== null,
          };
        });
        assert.deepEqual(seen.says, [...SLIMMED_SAYS]);
        assert.ok(seen.smallest >= 43.5, `a button is ${seen.smallest} px tall`);
        assert.deepEqual({ isOneRow: seen.isOneRow, isWide: seen.isWide, cut: seen.cut, isFitted: seen.isFitted }, { isOneRow: true, isWide: false, cut: [], isFitted: false });
        assert.deepEqual(errors, []);
      } finally {
        await context.close();
        folder.remove();
      }
    });
  }
}
