#!/usr/bin/env node
/**
 * Offline checks for keeping the two games apart (lib/game.js), the climber
 * on the first game's banner (lib/sts1-climber.js) and "Then and now"
 * (lib/then-now.js).
 *
 * Run: node Web/scripts/verify-game-shelves.mjs   (part of `make preflight`)
 */

import assert from "node:assert/strict";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const LIB = join(dirname(fileURLToPath(import.meta.url)), "..", "lib");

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

/** A page for lib/game.js to read. @param {{ game?: string, host?: string, stored?: Record<string, string>, isBlocked?: boolean }} [page] */
function openPage({ game, host = "web", stored = {}, isBlocked = false } = {}) {
  const kept = new Map(Object.entries(stored));
  const visited = [];
  const attributes = { "data-game": game, "data-host": host };
  globalThis.document = { documentElement: { getAttribute: (name) => attributes[name] ?? null } };
  globalThis.window = {
    localStorage: {
      getItem: (key) => { if (isBlocked) throw new Error("blocked"); return kept.get(key) ?? null; },
      setItem: (key, value) => { if (isBlocked) throw new Error("blocked"); kept.set(key, value); },
    },
    location: { assign: (url) => visited.push(url) },
  };
  return { kept, visited };
}

let copies = 0;
/** A module's own fresh copy, so it reads the page that is open now. @param {string} name */
const fresh = (name) => import(`${join(LIB, name)}?copy=${++copies}`);

await check("a page is Slay the Spire 2 unless it says otherwise", async () => {
  delete globalThis.document;
  assert.equal((await fresh("game.js")).GAME, 2);
  openPage({ game: "2" });
  assert.equal((await fresh("game.js")).GAME, 2);
  openPage({ game: "1" });
  const one = await fresh("game.js");
  assert.deepEqual([one.GAME, one.IS_FIRST_GAME, one.THIS_GAME.title, one.THIS_GAME.maxAscension, one.otherGame()], [1, true, "Slay the Spire", 20, 2]);
});

await check("Co-op, Highlights and Run Coach are Slay the Spire 2's tabs", async () => {
  const { hasTab } = await fresh("game.js");
  for (const tab of ["coop", "highlights", "beta", "overlay"]) assert.deepEqual([hasTab(tab, 1), hasTab(tab, 2)], [false, true], tab);
  for (const tab of ["overview", "runs", "news", "settings"]) assert.equal(hasTab(tab, 1), true, tab);
});

await check("an import on the first game's side is counted apart from Slay the Spire 2's", async () => {
  const { countedAs } = await fresh("game.js");
  assert.equal(countedAs("ingest-runs-committed", 1), "sts1-ingest-runs-committed");
  assert.equal(countedAs("ingest-runs-committed", 2), "ingest-runs-committed");
  assert.equal(countedAs("oauth-nonce-missing", 1), "oauth-nonce-missing", "only imports have a game");
  assert.ok(countedAs("ingest-folder-input-picked", 1).length <= 40, "the server cuts a name at 40");
});

await check("each game has its own climbers", async () => {
  const { GAMES } = await fresh("game.js");
  assert.ok(GAMES[1].roster.includes("watcher") && !GAMES[2].roster.includes("watcher"));
  assert.ok(GAMES[2].roster.includes("regent") && !GAMES[1].roster.includes("regent"));
});

await check("Slay the Spire 2 keeps the storage names it always had", async () => {
  const { gameKey } = await fresh("game.js");
  assert.equal(gameKey("current", 2), "current");
  assert.equal(gameKey("current", 1), "current.sts1");
});

await check("a run says which game it is from", async () => {
  const { gameOfRun } = await fresh("game.js");
  assert.deepEqual([{ id: "s1-1772153724" }, { id: "1772153724" }, { id: null }, {}, null].map(gameOfRun), [1, 2, 2, 2, 2]);
});

await check("only Slay the Spire 2 has co-op, beta and the overlay", async () => {
  const { hasTab } = await fresh("game.js");
  for (const tab of ["coop", "beta", "overlay"]) assert.deepEqual([hasTab(tab, 1), hasTab(tab, 2)], [false, true], tab);
  for (const tab of ["overview", "runs", "cards", "settings"]) assert.ok(hasTab(tab, 1), tab);
});

await check("the logos open the other game, on the same tab where it has one", async () => {
  const { kept, visited } = openPage({ game: "2" });
  const { showGame, chosenGame } = await fresh("game.js");
  assert.equal(chosenGame(), null);
  showGame(1, "cards");
  assert.equal(chosenGame(), 1);
  showGame(1, "coop");
  showGame(2, "coop");
  assert.deepEqual(visited, ["/?game=1&tab=cards", "/?game=1", "/?game=2&tab=coop"]);
  assert.equal(kept.get("vault.web.game"), "2");
});

await check("without storage the address still carries the game", async () => {
  const { visited } = openPage({ game: "2", isBlocked: true });
  const { showGame, chosenGame } = await fresh("game.js");
  showGame(1);
  assert.deepEqual(visited, ["/?game=1"]);
  assert.equal(chosenGame(), null);
});

await check("the apps show only the second game", async () => {
  openPage({ game: "2", host: "desktop" });
  assert.equal((await fresh("game.js")).canSwitchGame(), false);
  openPage({ game: "2" });
  assert.equal((await fresh("game.js")).canSwitchGame(), true);
});

await check("the banner is the climber picked, else the newest run's", async () => {
  const runs = [{ character: "Silent" }, { character: "defect" }];
  const { kept } = openPage({ game: "1" });
  const banner = await fresh("sts1-climber.js");
  assert.equal(banner.bannerClimber([]), "ironclad");
  assert.equal(banner.bannerClimber(runs), "silent");
  assert.equal(banner.pickBannerClimber("regent"), false);
  assert.equal(banner.pickBannerClimber("watcher"), true);
  assert.equal(banner.pickBannerClimber("watcher"), false);
  assert.equal(banner.bannerClimber(runs), "watcher");
  openPage({ game: "1", stored: Object.fromEntries(kept) });
  assert.equal((await fresh("sts1-climber.js")).bannerClimber(runs), "watcher");
  openPage({ game: "1", stored: { "vault.web.banner.climber.sts1": "nobody" } });
  assert.equal((await fresh("sts1-climber.js")).bannerClimber(runs), "silent");
});

await check("a picked folder belongs to the game it holds", async () => {
  const { gameOfFiles } = await fresh("linked-saves.js");
  const one = (name) => new File([JSON.stringify({ character_chosen: "DEFECT", master_deck: [], path_per_floor: [] })], name);
  const two = (name) => new File([JSON.stringify({ players: [], map_point_history: [] })], name);
  const many = Array.from({ length: 100 }, (_, i) => one(`${i}.run`));
  assert.equal(await gameOfFiles(many, 2), 1);
  assert.equal(await gameOfFiles([two("a.run")], 1), 2);
  assert.equal(await gameOfFiles([one("a.run"), two("b.run")], 1), 1);
  assert.equal(await gameOfFiles([one("a.run"), two("b.run")], 2), 2);
  assert.equal(await gameOfFiles([new File(["{"], "a.run"), new File(["{}"], "settings.save")], 2), 2);
  assert.equal(await gameOfFiles([], 1), 1);
});

await check("a copy that knows less never replaces one with the run's history", async () => {
  const { mergeWithLoaded } = await fresh("sync-bridge-core.js");
  const merged = mergeWithLoaded([{ id: "s1-1" }, { id: "s1-2", log: "new" }], { loaded: [{ id: "s1-1", log: "x" }, { id: "s1-2", log: "old" }, { id: "s1-3" }], live: null });
  assert.deepEqual(merged, [{ id: "s1-1", log: "x" }, { id: "s1-2", log: "new" }, { id: "s1-3" }]);
});

await check("runs saved signed out and signed in are joined, the fuller copy of each kept", async () => {
  const { joinRecords } = await fresh("history-store.js");
  const guest = { savedAt: "a", runs: [{ id: "s1-1", log: "x" }, { id: "s1-2" }] };
  const account = { savedAt: "b", runs: [{ id: "s1-1" }, { id: "s1-3" }] };
  const joined = joinRecords([null, account, guest]);
  assert.deepEqual(joined.runs.map((run) => run.id), ["s1-1", "s1-3", "s1-2"]);
  assert.equal(joined.runs[0].log, "x");
  assert.equal(joined.savedAt, "b");
  assert.equal(joinRecords([null, null]), null);
  assert.equal(joinRecords([account]), account);
});

const { climberRecord, climberToCompare, clock } = await fresh("then-now.js");
const climb = (character, won, ascension, playTimeSeconds, rest = {}) => ({ character, won, ascension, playTimeSeconds, gameMode: "standard", ...rest });

await check("Then and now counts every climb, and records from standard runs only", () => {
  const runs = [climb("ironclad", true, 13, 2186), climb("Ironclad", false, 14, 480), climb("ironclad", true, 0, 1483, { gameMode: "custom" }), climb("silent", true, 20, 900), climb("ironclad", false, 14, 60, { inProgress: true })];
  assert.deepEqual(climberRecord(runs, "ironclad"), { climbs: 3, wins: 2, winratePct: (2 / 3) * 100, highestWin: 13, fastestSeconds: 2186 });
  assert.deepEqual(climberRecord(runs, "defect"), { climbs: 0, wins: 0, winratePct: 0, highestWin: null, fastestSeconds: null });
});

await check("it compares the climber wanted, else the one played most", () => {
  const then = [climb("silent", false, 1, 1), climb("silent", false, 1, 1)];
  const now = [climb("ironclad", false, 1, 1), climb("regent", false, 1, 1)];
  const shared = ["ironclad", "silent", "defect"];
  assert.equal(climberToCompare(then, now, shared, "ironclad"), "ironclad");
  assert.equal(climberToCompare(then, now, shared, "defect"), "silent");
  assert.equal(climberToCompare(then, now, shared, "watcher"), "silent");
  assert.equal(climberToCompare([], [], shared, "ironclad"), null);
});

await check("times read like the game's", () => {
  assert.deepEqual([null, 1483, 3723, 59.6].map(clock), ["—", "24:43", "1:02:03", "1:00"]);
});

if (!process.exitCode) console.log(`verify-game-shelves: all ${passed} checks passed`);
