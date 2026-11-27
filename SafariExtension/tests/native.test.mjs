// The Safari adapter (WebExtension/native.js): file: URLs to native requests
// and back, without Safari or the native side.
//
//   node --test SafariExtension/tests/*.test.mjs

import { test } from "node:test";
import assert from "node:assert/strict";
import { pathFromFileUrl, fileUrlFromPath, toListingPage, createNativeReader, NATIVE_PROTOCOL } from "../WebExtension/native.js";
import { parseDirectoryListing, looksLikeDirectoryListing } from "../../Extension/lib/listing.js";
import { isGameRootUrl, rootCandidates, describeRoot } from "../../Extension/lib/paths.js";

const ROOT = "/Users/tester/Library/Application Support/SlayTheSpire2";

test("the game folder's path becomes the same file: URL lib/paths.js builds for it", () => {
  const url = fileUrlFromPath(ROOT);
  assert.equal(url, "file:///Users/tester/Library/Application%20Support/SlayTheSpire2/");
  assert.deepEqual(rootCandidates("mac", "file:///Users/tester/"), [url]);
  assert.equal(isGameRootUrl(url), true);
  assert.equal(describeRoot(url), ROOT);
  assert.equal(fileUrlFromPath(`${ROOT}/`), url);
});

test("user names with spaces, accents and symbols survive the round trip", () => {
  for (const name of ["Jane Doe", "José", "名前", "a#b?c%d"]) {
    const root = `/Users/${name}/Library/Application Support/SlayTheSpire2`;
    const url = fileUrlFromPath(root);
    assert.equal(isGameRootUrl(url), true, name);
    assert.equal(pathFromFileUrl(url), `${root}/`, name);
  }
});

test("only absolute file: URLs become paths", () => {
  assert.equal(pathFromFileUrl("file:///etc/hosts"), "/etc/hosts");
  for (const url of ["https://app.spirevault.app/", "file://host/x", "/etc/hosts", "", null, "file:///a/%E0%A4%A", "file:///a/%00b"]) {
    assert.equal(pathFromFileUrl(url), null, String(url));
  }
  assert.equal(fileUrlFromPath("relative/SlayTheSpire2"), "");
  assert.equal(fileUrlFromPath(""), "");
});

test("native folder entries read back through lib/listing.js exactly", () => {
  const entries = [
    { name: "1777000000.run", dir: false, size: 21405, mtime: 1777000000 },
    { name: "history", dir: true, size: 0, mtime: 1777000001 },
    { name: 'odd "quoted" name.run', dir: false, size: 3, mtime: 5 },
    { name: "émoji 🗡️.run", dir: false, size: 4, mtime: 6 },
  ];
  const page = toListingPage(entries);
  assert.equal(looksLikeDirectoryListing(page), true);
  assert.deepEqual(parseDirectoryListing(page), entries.map(({ name, dir, size, mtime }) => ({ name, isDir: dir, size, mtime })));
});

test("an empty folder is still a listing, with no entries", () => {
  const page = toListingPage([]);
  assert.equal(looksLikeDirectoryListing(page), true);
  assert.deepEqual(parseDirectoryListing(page), []);
});

test("malformed or unsafe entries never reach lib/sync.js", () => {
  const page = toListingPage([
    { name: "ok.run", dir: false, size: 1, mtime: 1 },
    { name: "../escape.run", dir: false, size: 1, mtime: 1 },
    { name: "..", dir: true, size: 0, mtime: 1 },
    { name: "a/b.run", dir: false, size: 1, mtime: 1 },
    { name: "bad\u0000.run", dir: false, size: 1, mtime: 1 },
    { name: "\ud800.run", dir: false, size: 1, mtime: 1 },
    { name: "neg.run", dir: false, size: -1, mtime: 1 },
    { name: "float.run", dir: false, size: 1.5, mtime: 1 },
    { name: "str.run", dir: "no", size: 1, mtime: 1 },
    { name: 7, dir: false, size: 1, mtime: 1 },
    null,
  ]);
  assert.deepEqual(parseDirectoryListing(page).map((e) => e.name), ["ok.run"]);
});

/** A pretend native side that records what it was asked. */
function fakeNative(answer) {
  const asked = [];
  return {
    asked,
    send: async (message) => {
      asked.push(message);
      return answer(message);
    },
  };
}

test("a folder URL asks the native side to list it, a file URL to read it", async () => {
  const native = fakeNative((m) => (m.op === "list"
    ? { ok: true, entries: [{ name: "a.run", dir: false, size: 2, mtime: 3 }] }
    : { ok: true, text: "{}" }));
  const reader = createNativeReader(native.send);
  const listing = await reader.readUrl("file:///Users/tester/Library/Application%20Support/SlayTheSpire2/steam/");
  assert.equal(listing.ok, true);
  assert.deepEqual(parseDirectoryListing(listing.text), [{ name: "a.run", isDir: false, size: 2, mtime: 3 }]);
  const file = await reader.readUrl("file:///Users/tester/Library/Application%20Support/SlayTheSpire2/steam/1/a.run");
  assert.deepEqual(file, { ok: true, text: "{}" });
  assert.deepEqual(native.asked, [
    { v: NATIVE_PROTOCOL, op: "list", path: `${ROOT}/steam/` },
    { v: NATIVE_PROTOCOL, op: "read", path: `${ROOT}/steam/1/a.run` },
  ]);
});

test("a refusal, a malformed answer or a native side that is gone reads as nothing", async () => {
  const answers = [
    { ok: false, reason: "outside" },
    { ok: true },
    { ok: true, entries: "nope" },
    null,
    "text",
  ];
  for (const answer of answers) {
    const reader = createNativeReader(async () => answer);
    assert.deepEqual(await reader.readUrl("file:///x/"), { ok: false }, JSON.stringify(answer));
    assert.deepEqual(await reader.readUrl("file:///x/a.run"), { ok: false }, JSON.stringify(answer));
  }
  const thrown = createNativeReader(async () => { throw new Error("no native app"); });
  assert.deepEqual(await thrown.readUrl("file:///x/a.run"), { ok: false });
});

test("a URL that is not a file: URL is never sent to the native side", async () => {
  const native = fakeNative(() => ({ ok: true, text: "x" }));
  const reader = createNativeReader(native.send);
  assert.deepEqual(await reader.readUrl("https://app.spirevault.app/"), { ok: false });
  assert.deepEqual(native.asked, []);
});

test("folder status names the one folder the native side may read", async () => {
  const ready = createNativeReader(async () => ({ ok: true, v: 1, root: ROOT, state: "ready" }));
  assert.deepEqual(await ready.folderStatus(), {
    reachable: true,
    state: "ready",
    rootUrl: "file:///Users/tester/Library/Application%20Support/SlayTheSpire2/",
    folder: ROOT,
  });
  const missing = createNativeReader(async () => ({ ok: true, v: 1, root: ROOT, state: "missing" }));
  assert.equal((await missing.folderStatus()).state, "missing");
  const odd = createNativeReader(async () => ({ ok: true, v: 1, root: ROOT, state: "weird" }));
  assert.equal((await odd.folderStatus()).state, "denied");
  for (const answer of [null, { ok: false }, { ok: true, root: "relative" }, { ok: true }]) {
    const reader = createNativeReader(async () => answer);
    assert.deepEqual(await reader.folderStatus(), { reachable: false, state: "denied", rootUrl: "", folder: "" });
  }
});
