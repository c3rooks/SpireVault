/**
 * Slay the Spire and Slay the Spire 2 side by side: the two logos turn the
 * page from any tab and nothing sends it back, nothing lies over them, and
 * each game keeps its own runs and its own save folder. The Overview's last
 * run says what its cards and relics are, by mouse, by keyboard and by touch.
 *
 * A group of scripts/verify-ui-next.mjs (`--only games`). Runs in Safari's
 * engine as well as Chromium's: it was in Safari that the logo did nothing.
 */

import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium, webkit } from "playwright";

const LAST_TAB = "vault.web.last-tab";
const LINKED_NAME = "vault.web.history.linked-name";
/** Long enough for boot's own tab restores, which are what used to turn the page back. */
const SETTLE_MS = 2_500;
const PHONE = Object.freeze({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

/** One finished climb as Slay the Spire writes it. @param {number} i */
const climb = (i) => ({
  play_id: `00000000-0000-4000-8000-00000000000${i}`, character_chosen: "IRONCLAD", ascension_level: i, seed_played: String(4_000 + i),
  victory: i === 1, ...(i === 1 ? {} : { killed_by: "Gremlin Nob" }), floor_reached: 3, playtime: 600, timestamp: 1_771_369_759 + i * 3600, score: 100,
  path_per_floor: ["M", "$", "E"], path_taken: ["M", "$", "E"], current_hp_per_floor: [70, 70, 40], max_hp_per_floor: [80, 80, 80], gold_per_floor: [110, 50, 80],
  relics: ["Burning Blood"], master_deck: ["Strike_R", "Defend_R", "Bash", "Anger"], card_choices: [{ floor: 1, picked: "Anger", not_picked: ["Clash"] }],
  damage_taken: [{ floor: 1, damage: 6, enemies: "Cultist", turns: 3 }],
});

/** A folder of three climbs, as the game lays it out. @returns {{ pick: string, remove: () => void }} */
function firstGameFolder() {
  const root = mkdtempSync(join(tmpdir(), "sts1-"));
  const runs = join(root, "SlayTheSpire", "runs", "IRONCLAD");
  mkdirSync(runs, { recursive: true });
  for (const i of [1, 2, 3]) writeFileSync(join(runs, `177136975${i}.run`), JSON.stringify(climb(i)));
  return { pick: join(root, "SlayTheSpire"), remove: () => rmSync(root, { recursive: true, force: true }) };
}

/** Any address that is not this computer's: a local one hides the connection line's real states. */
const PUBLIC_ORIGIN = "https://spirevault.test";
/** The page calls a line still on "Connecting…" trouble after three seconds. */
const LINE_SETTLES_MS = 4_500;
const PLAYER = Object.freeze({ steamID: "76561198000000001", personaName: "TestClimber" });

/**
 * What the line under the account card says for a signed-in player on the
 * real site: this computer's files, served under a public address.
 * @param {import("playwright").Browser} browser @param {string} base @param {string} look @param {1 | 2} game
 * @returns {Promise<{ game: string | undefined, state: string | undefined, label: string | undefined }>}
 */
async function connectionLine(browser, base, look, game) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: "block" });
  try {
    await context.addInitScript((session) => localStorage.setItem("vault.web.session", session),
      JSON.stringify({ ...PLAYER, sessionToken: "test-token", signedInAt: "2026-11-01T00:00:00.000Z" }));
    await context.route(() => true, async (route) => {
      const url = new URL(route.request().url());
      if (url.origin !== PUBLIC_ORIGIN) return route.abort();
      if (url.pathname === "/api/_session") return route.fulfill({ json: PLAYER });
      if (url.pathname === "/api/presence") return route.fulfill({ json: {} });
      if (url.pathname.startsWith("/api/")) return route.fulfill({ status: 404, json: {} });
      return route.fulfill({ response: await route.fetch({ url: `${base}${url.pathname}${url.search}` }) });
    });
    const page = await context.newPage();
    await page.goto(`${PUBLIC_ORIGIN}/?ui=${look}&game=${game}`, { waitUntil: "domcontentloaded" });
    await page.waitForFunction(() => window.SpireVault && !window.SpireVault.__isStub, null, { timeout: 20_000 });
    await page.waitForTimeout(LINE_SETTLES_MS);
    return await page.evaluate(() => ({
      game: document.documentElement.dataset.game,
      state: document.getElementById("status-dot")?.dataset.state,
      label: document.getElementById("status-label")?.textContent.trim(),
    }));
  } finally {
    await context.unrouteAll({ behavior: "ignoreErrors" });
    await context.close();
  }
}

/** @param {import("playwright").Page} page */
const whereItIs = (page) => page.evaluate(() => ({
  game: document.documentElement.dataset.game,
  tab: document.querySelector(".tab-panel[data-tab]:not([hidden])")?.dataset.tab,
}));

/** Taps a game's logo and waits until the page has settled. @param {import("playwright").Page} page @param {1 | 2} game */
async function tapLogo(page, game) {
  await page.locator(`a[data-show-game="${game}"]:visible`).first().click({ timeout: 5_000 });
  await page.waitForFunction((want) => document.documentElement.dataset.game === want && window.SpireVault && !window.SpireVault.__isStub, String(game), { timeout: 15_000 });
  await page.waitForTimeout(SETTLE_MS);
}

/** Runs one engine's checks. @param {string} name @param {import("playwright").Browser} browser @param {any} tools */
async function inEngine(name, browser, { open, check, base }) {
  await check(`both games (${name}): signed in on the real site, the connection line is green in both looks`, async () => {
    for (const look of ["next", "classic"]) {
      const lines = await Promise.all([connectionLine(browser, base, look, 1), connectionLine(browser, base, look, 2)]);
      assert.deepEqual(lines, [
        { game: "1", state: "online", label: "Signed in" },
        { game: "2", state: "online", label: "Live on the feed" },
      ], look);
    }
  });

  for (const look of ["next", "classic"]) {
    await check(`both games (${name}, ${look}): signed in on Co-op, the first logo opens Slay the Spire and it stays open`, async () => {
      const { context, page } = await open(browser, `/?ui=${look}`, { signedIn: true });
      try {
        await page.evaluate(() => window.SpireVault.switchTab("coop"));
        assert.equal(await page.evaluate((key) => localStorage.getItem(key), LAST_TAB), "coop");
        await tapLogo(page, 1);
        assert.deepEqual(await whereItIs(page), { game: "1", tab: "overview" });
        await page.reload({ waitUntil: "domcontentloaded" });
        await page.waitForTimeout(SETTLE_MS);
        assert.equal((await whereItIs(page)).game, "1", "and after a reload");
        await tapLogo(page, 2);
        assert.equal((await whereItIs(page)).game, "2", "the second logo goes back");
      } finally {
        await context.close();
      }
    });
  }

  for (const [size, options] of [["desktop", {}], ["phone", PHONE]]) {
    await check(`both games (${name}, ${size}): on a first visit the "new look" notice leaves both logos free to tap`, async () => {
      const { context, page } = await open(browser, "/", { ...options, freshVisitor: true });
      try {
        await page.waitForSelector(".v-look-notice");
        const covered = await page.evaluate(() => [...document.querySelectorAll("a[data-show-game]")].flatMap((logo) => {
          const box = logo.getBoundingClientRect();
          if (box.width === 0) return [];
          const isFree = [0.1, 0.5, 0.9].every((x) => logo.contains(document.elementFromPoint(box.left + box.width * x, box.top + box.height / 2)));
          return isFree ? [] : [logo.dataset.showGame];
        }));
        assert.deepEqual(covered, []);
        await page.evaluate(() => { document.getElementById("run-detail-modal").hidden = false; });
        const isOnTop = await page.evaluate(() => {
          const card = document.querySelector(".v-look-notice");
          const box = card.getBoundingClientRect();
          return card.contains(document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2));
        });
        assert.equal(isOnTop, false, "an open run lies over the notice");
        await page.evaluate(() => { document.getElementById("run-detail-modal").hidden = true; });
        await tapLogo(page, 1);
        assert.equal((await whereItIs(page)).game, "1");
      } finally {
        await context.close();
      }
    });
  }

  await check(`both games (${name}): a Slay the Spire folder picked on the other side loads there, and each keeps its own folder`, async () => {
    const folder = firstGameFolder();
    const { context, page } = await open(browser, "/?ui=next");
    try {
      await page.evaluate((key) => localStorage.setItem(key, "SlayTheSpire2"), LINKED_NAME);
      await page.setInputFiles("#history-folder-input", folder.pick);
      await page.waitForFunction(() => document.documentElement.dataset.game === "1", null, { timeout: 15_000 });
      await page.waitForSelector("#overview-body .v-ov", { timeout: 15_000 });
      await page.waitForTimeout(SETTLE_MS);
      const names = await page.evaluate((key) => [localStorage.getItem(key), localStorage.getItem(`${key}.sts1`)], LINKED_NAME);
      assert.deepEqual(names, ["SlayTheSpire2", "SlayTheSpire"]);
      await page.evaluate(() => window.SpireVault.switchTab("runs"));
      await page.waitForSelector("#runs-body .run-row, #runs-body [data-run-id]");
      const shown = await page.evaluate(() => new Set([...document.querySelectorAll("#runs-body [data-run-id]")].map((row) => row.dataset.runId)).size);
      assert.equal(shown, 3);
    } finally {
      await context.close();
      folder.remove();
    }
  });
}

/** The Overview with the three climbs loaded. @param {any} open @param {import("playwright").Browser} browser @param {object} options */
async function openWithClimbs(open, browser, options) {
  const folder = firstGameFolder();
  const { context, page } = await open(browser, "/?ui=next", options);
  await page.setInputFiles("#history-folder-input", folder.pick);
  await page.waitForSelector('[data-peek^="lr-relic"]', { timeout: 15_000 });
  await page.waitForTimeout(SETTLE_MS);
  return { page, close: async () => { await context.close(); folder.remove(); } };
}

/** What the open panel says, or "" when it is closed. @param {import("playwright").Page} page */
const panelSays = (page) => page.evaluate(() => {
  const panel = document.getElementById("ov-peek");
  return panel && !panel.hidden ? panel.textContent.replace(/\s+/g, " ").trim() : "";
});

/** @param {import("playwright").Page} page @param {RegExp} words */
async function panelOpens(page, words) {
  await page.waitForFunction(() => document.getElementById("ov-peek")?.hidden === false, null, { timeout: 3_000 });
  assert.match(await panelSays(page), words);
}

/** @param {import("playwright").Page} page */
const panelCloses = (page) => page.waitForFunction(() => document.getElementById("ov-peek")?.hidden === true, null, { timeout: 3_000 });

/** The last run's cards and relics. @param {string} name @param {import("playwright").Browser} browser @param {any} tools */
async function lastRunPanel(name, browser, { open, check }) {
  await check(`last run (${name}): a card is sharp, and the panel over it opens and closes`, async () => {
    const { page, close } = await openWithClimbs(open, browser, {});
    try {
      const anger = page.locator('[data-peek^="lr-card"]').filter({ has: page.locator('img[src*="anger"]') });
      const drawn = await anger.locator("img").evaluate((img) => ({ file: img.naturalWidth, shown: img.clientWidth * devicePixelRatio, title: img.closest(".v-lr").querySelectorAll(".v-lr-cards [title], .v-lr-relics [title]").length }));
      assert.ok(drawn.shown > 100 && drawn.file >= drawn.shown, JSON.stringify(drawn));
      assert.equal(drawn.title, 0, "the browser's own label is gone");
      await anger.hover();
      await panelOpens(page, /^Anger.*Picked up.*Floor 1/);
      await page.mouse.move(5, 5);
      await panelCloses(page);
      await page.locator('[data-peek^="lr-relic"]').first().hover();
      await panelOpens(page, /^Burning Blood.*Starter relic/);
      await page.keyboard.press("Escape");
      await panelCloses(page);
    } finally {
      await close();
    }
  });

  await check(`last run (${name}, phone): a tap opens the panel and a second tap closes it`, async () => {
    const { page, close } = await openWithClimbs(open, browser, PHONE);
    try {
      const relic = page.locator('[data-peek^="lr-relic"]').first();
      await relic.tap();
      await panelOpens(page, /^Burning Blood/);
      await relic.tap();
      await panelCloses(page);
    } finally {
      await close();
    }
  });
}

/**
 * @param {{ open: (browser: import("playwright").Browser, path: string, options?: object) => Promise<any>, check: (name: string, fn: () => Promise<void>) => Promise<void>, base: string }} tools
 */
export async function runBothGames(tools) {
  for (const [name, engine] of [["Safari", webkit], ["Chromium", chromium]]) {
    const browser = await engine.launch();
    try {
      await inEngine(name, browser, tools);
      await lastRunPanel(name, browser, tools);
    } finally {
      await browser.close();
    }
  }
}
