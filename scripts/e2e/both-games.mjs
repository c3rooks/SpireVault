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

  await check(`both games (${name}): Highlights is Slay the Spire 2's, so the first game has no way in and a highlight's link opens the second`, async () => {
    const sides = [["next", {}], ["classic", {}], ["next", PHONE], ["classic", PHONE]];
    await Promise.all(sides.map(async ([look, options]) => {
      const { context, page } = await open(browser, `/?ui=${look}&game=1`, { ...options, signedIn: true });
      try {
        const size = options.isMobile ? "phone" : "desktop";
        await page.waitForTimeout(SETTLE_MS);
        if (look === "next" && options.isMobile) await page.locator(".v-mnav-more").tap();
        const waysIn = await page.evaluate(() => [...document.querySelectorAll('.nav-row[data-tab="highlights"], [data-mnav-tab="highlights"], [data-tab-link="highlights"]')]
          .filter((el) => el.checkVisibility()).map((el) => el.className));
        assert.deepEqual(waysIn, [], `${look}, ${size}`);
        await page.goto(`${base}/?ui=${look}&tab=highlights#h-0123456789abcdef0123456789abcdef`, { waitUntil: "domcontentloaded" });
        await page.waitForFunction(() => window.SpireVault && !window.SpireVault.__isStub, null, { timeout: 15_000 });
        await page.waitForTimeout(SETTLE_MS);
        assert.deepEqual(await whereItIs(page), { game: "2", tab: "highlights" }, `${look}, ${size}: the link`);
        assert.match(page.url(), /#h-0123/, "and the link still names the highlight");
      } finally {
        await context.close();
      }
    }));
  });

  await check(`both games (${name}): the SpireVault logo and name open Overview on the game you're on, and the look button beside them still works`, async () => {
    const sides = [["next", {}], ["classic", {}], ["next", PHONE]].flatMap(([look, options]) => ["1", "2"].map((game) => [look, options, game]));
    await Promise.all(sides.map(async ([look, options, game]) => {
      const where = `${look}, ${options.isMobile ? "phone" : "desktop"}, game ${game}`;
      const { context, page } = await open(browser, `/?ui=${look}&game=${game}`, { ...options, signedIn: true });
      try {
        await page.waitForTimeout(SETTLE_MS);
        await page.evaluate(() => window.SpireVault.switchTab("runs"));
        assert.deepEqual(await whereItIs(page), { game, tab: "runs" }, where);
        const home = page.locator(".sidebar-brand .sidebar-home");
        assert.equal(await home.count(), 1, `${where}: a way home`);
        assert.equal(await home.getAttribute("aria-label"), "SpireVault, go to Overview", where);
        const { width, height } = await home.boundingBox();
        assert.ok(height >= 44 && width >= 44, `${where}: ${width}x${height} is too small to tap`);
        const onTop = await home.evaluate((el) => [...el.querySelectorAll("img, .sidebar-wordmark")].filter((part) => part.checkVisibility()).every((part) => {
          const box = part.getBoundingClientRect();
          return document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2)?.closest(".sidebar-home") === el;
        }));
        assert.ok(onTop, `${where}: something lies over the logo`);
        await (options.isMobile ? home.tap() : home.click());
        await page.waitForTimeout(400);
        assert.deepEqual(await whereItIs(page), { game, tab: "overview" }, where);
        // On Overview already, it takes you back to the top of the page.
        await page.evaluate(() => { const sheet = document.createElement("style"); sheet.textContent = ".content { min-height: 4000px }"; document.head.append(sheet); window.scrollTo(0, 900); });
        if (!options.isMobile) {
          await home.click();
          await page.waitForFunction(() => window.scrollY === 0, null, { timeout: 3_000 });
          await page.locator(look === "next" ? ".sidebar-brand .v-theme-btn" : ".sidebar-brand .skin-switch--brand").click({ trial: true });
        }
      } finally {
        await context.close();
      }
    }));
  });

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

/** What the panel beside the path shows, and which floor is picked. @param {import("playwright").Page} page */
const floorShown = (page) => page.evaluate(() => ({
  says: document.querySelector(".v-lr [data-walk-panel]").textContent.replace(/\s+/g, " ").trim().match(/^Floor \d+/)?.[0],
  picked: [...document.querySelectorAll('.v-lr [data-floor][aria-pressed="true"]')].map((room) => room.getAttribute("data-floor")).join(),
}));

/** A mouse looks, a press picks, and the keyboard walks the path. @param {import("playwright").Page} page */
async function floorsOpen(page) {
  const rooms = page.locator(".v-lr [data-floor]");
  const last = String(await rooms.count());
  assert.deepEqual(await floorShown(page), { says: `Floor ${last}`, picked: last }, "it starts where the run ended");
  await rooms.first().hover();
  assert.deepEqual(await floorShown(page), { says: "Floor 1", picked: last }, "passing over a room shows it");
  await page.locator(".v-lr-name").hover();
  assert.deepEqual(await floorShown(page), { says: `Floor ${last}`, picked: last }, "and leaving brings the picked one back");
  await rooms.first().click();
  await page.locator(".v-lr-name").hover();
  assert.deepEqual(await floorShown(page), { says: "Floor 1", picked: "1" }, "a press picks it");
  await rooms.first().press("Enter");
  await rooms.nth(1).press("Enter");
  assert.deepEqual(await floorShown(page), { says: "Floor 2", picked: "2" }, "so does the keyboard");
}

/** Its path and its whole deck, opened in place; still open after a reload. @param {import("playwright").Page} page */
async function wholeRunOpens(page) {
  const counts = () => page.evaluate(() => ({ rooms: document.querySelectorAll(".v-lr [data-floor]").length, cards: document.querySelectorAll('.v-lr [data-peek^="lr-card"]').length }));
  assert.deepEqual(await counts(), { rooms: 0, cards: 0 }, "closed until it is asked for");
  await page.locator("[data-lr-open]").click();
  const shown = await counts();
  assert.ok(shown.rooms > 0 && shown.cards > 0, JSON.stringify(shown));
  assert.equal(await page.evaluate(() => document.activeElement?.hasAttribute("data-lr-open")), true, "the keyboard stays on the button");
  await floorsOpen(page);
  await page.reload();
  await page.locator('[data-lr-open][aria-expanded="true"]').waitFor({ timeout: 15_000 });
  assert.deepEqual(await counts(), shown);
}

/** The last run's cards and relics. @param {string} name @param {import("playwright").Browser} browser @param {any} tools */
async function lastRunPanel(name, browser, { open, check }) {
  await check(`last run (${name}): a card is sharp, pointing at it adds where it came from, and a press shows it large`, async () => {
    const { page, close } = await openWithClimbs(open, browser, {});
    try {
      const anger = page.locator('[data-peek^="lr-high"]').filter({ has: page.locator('img[src*="anger"]') });
      await anger.locator("img").evaluate((img) => img.decode());
      const drawn = await anger.locator("img").evaluate((img) => ({ file: img.naturalWidth, shown: img.clientWidth * devicePixelRatio, title: img.closest(".v-lr").querySelectorAll(".v-lr-cards [title], .v-lr-relics [title]").length }));
      assert.ok(drawn.shown > 90 && drawn.file >= drawn.shown, JSON.stringify(drawn));
      assert.equal(drawn.title, 0, "the browser's own label is gone");
      await anger.hover();
      await panelOpens(page, /^(?!Anger).*Picked up.*Floor 1/);
      await anger.click();
      await panelOpens(page, /^Anger.*Picked up.*Floor 1/);
      assert.equal(await page.locator("#ov-peek .rp-peek-art").count(), 1, "a press shows the card large");
      await anger.click();
      await panelCloses(page);
      await page.mouse.move(5, 5);
      await panelCloses(page);
      await page.locator('[data-peek^="lr-relic"]').first().hover();
      await panelOpens(page, /^Burning Blood.*Starter relic/);
      await page.keyboard.press("Escape");
      await panelCloses(page);
      await wholeRunOpens(page);
    } finally {
      await close();
    }
  });

  await check(`overview (${name}): the first game's climb calendar offers no co-op, not even one saved that way`, async () => {
    const { page, close } = await openWithClimbs(open, browser, {});
    try {
      await page.evaluate(() => localStorage.setItem("vault.web.overview.layout.v1.sts1", JSON.stringify({ v: 1, updatedAt: 1, items: [{ key: "calendar-1", id: "calendar", size: "W", settings: { mode: "coop" } }] })));
      await page.reload();
      const calendar = page.locator(".v-cal");
      await calendar.waitFor({ timeout: 15_000 });
      assert.match(await calendar.textContent(), /[1-9]\d* days? climbed/, "it still shows the days climbed");
      assert.equal(await calendar.locator('.v-sc-chip, [data-tab="coop"]').count(), 0, "no way from here to co-op");
    } finally {
      await close();
    }
  });

  await check(`last run (${name}, phone): a tap opens the panel and a second tap closes it`, async () => {
    const { page, close } = await openWithClimbs(open, browser, PHONE);
    try {
      const card = page.locator('[data-peek^="lr-high"]').first();
      await card.tap();
      await page.locator("#ov-peek .rp-peek-art").waitFor({ timeout: 3_000 });
      await card.tap();
      await panelCloses(page);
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
