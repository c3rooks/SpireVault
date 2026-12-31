// What a visitor sees before signing in or bringing in a save: the sample
// runs. They have to look as full and as tidy as a player's own, on the
// Overview's Last run and on the run page.

import assert from "node:assert/strict";

import { floorFitFaults } from "./floors.mjs";

const WIDTHS = Object.freeze([1440, 1100, 768, 390]);
/** Runs to step back through at each width. */
const STEPS = 6;
/** A card file is 205 px wide with clear edges: 11 on the left, 13 on the right. */
const EDGE = Object.freeze({ width: 205, left: 11, right: 13 });
const SLACK = 1.5;
/** The run whose floors and cards were reported on 2026-12-31. */
const REPORTED_RUN = 5;

/** The Last run box as drawn. @param {typeof EDGE} edge */
function lastRunBox(edge) {
  const box = document.querySelector("#overview-body .v-lr");
  const rect = (/** @type {string} */ s) => box.querySelector(s).getBoundingClientRect();
  const faces = [...box.querySelectorAll(".v-lr-cards .rp-card-face")].map((face) => face.getBoundingClientRect());
  const [first, last] = [faces[0], faces[faces.length - 1]];
  return {
    cards: faces.length,
    leftOff: first.left + (first.width * edge.left) / edge.width - rect(".v-lr-who").left,
    rightOff: last.right - (last.width * edge.right) / edge.width - rect(".v-lr-nav").right,
    underCards: [...box.querySelectorAll(".v-lr-cards li")].map((li) => li.innerText.trim()).filter(Boolean),
    says: box.querySelector(".v-lr-main").innerText.replace(/\s+/g, " "),
    isWide: document.documentElement.scrollWidth > innerWidth,
  };
}

/** The open panel over a card: how much wider it is than the card in it. */
function panelOverCard() {
  const panel = document.querySelector("#run-detail-modal .rp-peek:not([hidden]), .rp-peek:not([hidden])");
  const art = panel.querySelector(".rp-peek-art").getBoundingClientRect();
  return { spare: panel.getBoundingClientRect().width - art.width, says: panel.innerText.replace(/\s+/g, " ").trim() };
}

/** @param {import("playwright").Page} page @param {number} place 1 for the newest run */
async function openSample(page, place) {
  await page.waitForSelector("#overview-body .v-lr");
  for (let i = 1; i < place; i += 1) await page.locator('#overview-body [data-lr-step="older"]').click();
  await page.locator("#overview-body .v-lr .v-btn").filter({ hasText: "See the run" }).click();
  await page.waitForSelector("#run-detail-body .rb");
}

/** @param {import("playwright").Browser} browser @param {{ open: Function, check: Function }} tools */
export async function runSampleRuns(browser, { open, check }) {
  await check("samples: Last run tells HP and gold, its cards line up with the climbers and the arrows, and nothing is written under them", async () => {
    const { context, page, errors } = await open(browser, "/?ui=next");
    try {
      await page.waitForSelector("#overview-body .v-lr");
      for (const width of WIDTHS) {
        await page.setViewportSize({ width, height: 900 });
        for (let i = 0; i < STEPS; i += 1) {
          const box = await page.evaluate(lastRunBox, EDGE);
          const at = `${width} px, step ${i + 1}`;
          assert.match(box.says, /HP \d+\/\d+ Gold \d+/, at);
          assert.equal(box.isWide, false, `${at}: scrolls sideways`);
          assert.deepEqual(box.underCards.filter((text) => !/^×\d+$/.test(text)), [], `${at}: words under a card`);
          assert.ok(Math.abs(box.leftOff) <= SLACK, `${at}: the first card is ${box.leftOff.toFixed(1)} px off the climbers`);
          if (box.cards === 4) assert.ok(Math.abs(box.rightOff) <= SLACK, `${at}: the last card is ${box.rightOff.toFixed(1)} px off the arrows`);
          await page.locator('#overview-body [data-lr-step="older"]').click();
        }
      }
      assert.deepEqual(errors, []);
    } finally {
      await context.close();
    }
  });

  await check("samples: every floor of a sample run has a name and fits its panel, on a wide page and on a phone", async () => {
    for (const viewport of [{ width: 1440, height: 900 }, { width: 390, height: 844 }]) {
      const { context, page, errors } = await open(browser, "/?ui=next", { viewport });
      try {
        await openSample(page, REPORTED_RUN);
        if (viewport.width > 1000) assert.deepEqual(await floorFitFaults(page), []);
        const floors = await page.evaluate(() => [...document.querySelectorAll("#run-detail-body [data-floor]")].map((room) => {
          room.click();
          const panel = document.querySelector("#run-detail-body [data-walk-panel]");
          const name = panel.querySelector(".rf-name").textContent.trim();
          const words = panel.querySelector(".rf-text").getBoundingClientRect();
          const isUnder = [...panel.querySelectorAll(".rf-cards .rp-card-face")].map((face) => face.getBoundingClientRect())
            .some((card) => words.left < card.right - 1 && card.left < words.right - 1 && words.top < card.bottom - 1 && card.top < words.bottom - 1);
          return { floor: room.dataset.floor, name, isUnder };
        }));
        assert.ok(floors.length > 40);
        assert.deepEqual(floors.filter(({ name, isUnder }) => !name || name === "Unknown" || isUnder), [], `${viewport.width} px`);
        assert.deepEqual(errors, []);
      } finally {
        await context.close();
      }
    }
  });

  await check("samples: the panel over a card is as wide as the card, and does not say its name twice", async () => {
    const { context, page } = await open(browser, "/?ui=next");
    try {
      await openSample(page, REPORTED_RUN);
      await page.locator('#run-detail-body [data-peek="card:0"]').hover();
      await page.waitForSelector(".rp-peek:not([hidden])");
      const panel = await page.evaluate(panelOverCard);
      assert.ok(panel.spare < 80, `${panel.spare} px of the panel are empty`);
      assert.match(panel.says, /Picked up Starting deck/);
    } finally {
      await context.close();
    }
  });
}
