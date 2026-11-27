// lib/sync.js, unchanged from the Chrome extension, reading the fixture save
// folder through the real native side (the `savereader` tool, same rules as
// SafariWebExtensionHandler) and the Safari adapter. Everything Safari does
// except Safari itself and the sandbox.
//
//   node --test SafariExtension/tests/*.test.mjs      (builds SaveReader with swift the first time)

import { test, after } from "node:test";
import assert from "node:assert/strict";
import { cpSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createNativeReader } from "../WebExtension/native.js";
import { syncOnce, setPastedFolder, STORE_ROOT } from "../../Extension/lib/sync.js";
import { liveOnce } from "../../Extension/lib/live.js";
import { fakeStore } from "../../Extension/tests/helpers/fake-disk.mjs";
import { startNative } from "./helpers/native-cli.mjs";

const ME = "76561190000000001";
const FIXTURE = new URL("../../Extension/tests/fixtures/saves/SlayTheSpire2", import.meta.url).pathname;

// A copy, so planted links and live saves never touch the Chrome extension's fixtures.
const base = realpathSync(mkdtempSync(join(tmpdir(), "spirevault-safari-")));
const root = join(base, "home", "Library", "Application Support", "SlayTheSpire2");
cpSync(FIXTURE, root, { recursive: true });
writeFileSync(join(base, "secret.txt"), "not a run");
symlinkSync(join(base, "secret.txt"), join(root, "steam", ME, "profile1", "saves", "history", "1777999999.run"));
const LIVE_FIXTURE = new URL("../../Extension/tests/fixtures/live/current_run.save", import.meta.url).pathname;
cpSync(LIVE_FIXTURE, join(root, "steam", ME, "profile1", "saves", "current_run.save"));

const native = startNative({ root });
const reader = createNativeReader(native.send);
after(() => {
  native.close();
  rmSync(base, { recursive: true, force: true });
});

/** What background.js deps() hands lib/sync.js: the native root, already remembered. */
async function deps() {
  const folder = await reader.folderStatus();
  const store = fakeStore();
  if (folder.rootUrl) await store.set(STORE_ROOT, folder.rootUrl);
  return { readUrl: reader.readUrl, store, os: "mac" };
}

test("the native side names the game folder and says it is ready", async () => {
  const folder = await reader.folderStatus();
  assert.equal(folder.reachable, true);
  assert.equal(folder.state, "ready");
  assert.equal(folder.folder, root);
});

test("a first sync hands over every run of the signed-in account, text exactly as on disk", async () => {
  const result = await syncOnce(await deps(), { steamId: ME, known: {} });
  assert.equal(result.ok, true);
  assert.equal(result.steamId, ME);
  assert.deepEqual(result.profiles, ["profile1", "profile2", "modded/profile1"]);
  assert.deepEqual(result.files.map((f) => f.key).sort(), [
    "modded/profile1/saves/history/1777020000.run",
    "profile1/saves/history/1777000000.run",
    "profile1/saves/history/1777003600.run",
    "profile2/saves/history/1777010000.run",
  ]);
  for (const file of result.files) {
    assert.equal(file.text, readFileSync(join(root, "steam", ME, file.key), "utf8"), file.key);
  }
  assert.equal(result.hasMore, false);
});

test("the planted link to a file outside the folder is listed but never read", async () => {
  const result = await syncOnce(await deps(), { steamId: ME, known: {} });
  assert.equal(result.runFiles, 5, "lib/sync.js sees five .run names, link included");
  assert.equal(result.files.some((f) => f.key.endsWith("1777999999.run")), false);
  const refusedReads = native.sent.filter((m) => m.op === "read-many" && m.paths.some((p) => p.endsWith("1777999999.run")));
  assert.ok(refusedReads.length > 0, "it was asked for, and the native side refused it");
});

test("a second sync with the page's record reads no file at all", async () => {
  const first = await syncOnce(await deps(), { steamId: ME, known: {} });
  const known = Object.fromEntries(first.files.map((f) => [f.key, [f.size, f.mtime]]));
  const before = native.sent.length;
  const second = await syncOnce(await deps(), { steamId: ME, known });
  assert.deepEqual(second.files, []);
  const reads = native.sent.slice(before).filter((m) => m.op === "read-many").flatMap((m) => m.paths).filter((p) => !p.endsWith("1777999999.run"));
  assert.deepEqual(reads, []);
});

test("signed out, it takes the account folder used most recently", async () => {
  const result = await syncOnce(await deps(), { steamId: "", known: {} });
  assert.equal(result.ok, true);
  assert.match(result.steamId, /^\d{17}$/);
});

test("the run in progress can be listed and read: the reader is not limited to history/", async () => {
  const saves = await reader.readUrl(`${(await reader.folderStatus()).rootUrl}steam/${ME}/profile1/saves/`);
  assert.equal(saves.ok, true);
  assert.match(saves.text, /current_run\.save/);
  const live = await reader.readUrl(`${(await reader.folderStatus()).rootUrl}steam/${ME}/profile1/saves/current_run.save`);
  assert.equal(live.ok, true);
  assert.equal(live.text, readFileSync(LIVE_FIXTURE, "utf8"));
  const progress = await reader.readUrl(`${(await reader.folderStatus()).rootUrl}steam/${ME}/profile1/saves/progress.save`);
  assert.deepEqual(progress, { ok: false });
});

test("every request the native side got was inside the game folder", () => {
  const paths = native.sent.flatMap((m) => (m.op === "list" ? [m.path] : m.op === "read-many" ? m.paths : []));
  assert.ok(paths.length > 0);
  for (const path of paths) assert.ok(path === `${root}/` || path.startsWith(`${root}/`), path);
});

test("a folder pasted from elsewhere is refused by the native side", async () => {
  const result = await setPastedFolder(await deps(), "/Users/someone-else/Library/Application Support/SlayTheSpire2");
  assert.deepEqual(result, { ok: false, reason: "no-save-folder" });
});

test("without the native root remembered, lib/sync.js finds nothing: user folders are off limits", async () => {
  const result = await syncOnce({ readUrl: reader.readUrl, store: fakeStore(), os: "mac" }, { steamId: ME, known: {} });
  assert.deepEqual(result, { ok: false, reason: "no-save-folder" });
  const homes = native.sent.filter((m) => m.path === "/Users/");
  assert.ok(homes.length > 0, "it asked for /Users/ and was refused");
});

test("the run you're on comes back through the native side cleaned, then \"same\" until it changes", async () => {
  const first = await liveOnce(await deps(), { steamId: ME, known: null });
  assert.equal(first.ok, true);
  assert.equal(first.state, "live");
  assert.equal(first.key, "profile1/saves/current_run.save");
  assert.equal(typeof first.save, "object");
  assert.equal("rng" in first.save, false, "the random-number state is removed before it leaves the extension");
  const again = await liveOnce(await deps(), { steamId: ME, known: { key: first.key, size: first.size, mtime: first.mtime } });
  assert.equal(again.state, "same");
});

test("no run in progress for an account with no live save", async () => {
  const result = await liveOnce(await deps(), { steamId: "76561190000000002", known: null });
  assert.deepEqual(result, { ok: true, state: "none" });
});
