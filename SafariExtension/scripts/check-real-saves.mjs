#!/usr/bin/env node
// Reads this Mac's real save folder the way SpireVault Sync for Safari does:
// lib/sync.js (unchanged), the Safari adapter, and the native rules, through
// the `savereader` tool. Read-only. Prints counts and timings, no run data.
//
//   node SafariExtension/scripts/check-real-saves.mjs [--root <game folder>]

import { createNativeReader } from "../WebExtension/native.js";
import { syncOnce, STORE_ROOT } from "../../Extension/lib/sync.js";
import { fakeStore } from "../../Extension/tests/helpers/fake-disk.mjs";
import { startNative } from "../tests/helpers/native-cli.mjs";

const at = process.argv.indexOf("--root");
const native = startNative(at > 0 ? { root: process.argv[at + 1] } : {});
const reader = createNativeReader(native.send);
try {
  const folder = await reader.folderStatus();
  console.log(`game folder: ${folder.state}`);
  if (folder.state !== "ready") process.exit(1);
  const store = fakeStore({ [STORE_ROOT]: folder.rootUrl });
  const deps = { readUrl: reader.readUrl, store, os: "mac" };

  let known = {};
  let taken = 0;
  let passes = 0;
  const started = performance.now();
  for (;;) {
    const result = await syncOnce(deps, { steamId: "", known });
    if (!result.ok) { console.log(`refused: ${result.reason}`); process.exit(1); }
    passes += 1;
    taken += result.files.length;
    for (const f of result.files) known = { ...known, [f.key]: [f.size, f.mtime] };
    for (const f of result.skipped) known = { ...known, [f.key]: [f.size, f.mtime] };
    if (passes === 1) console.log(`run files on disk: ${result.runFiles} in ${result.profiles.length} profile(s)`);
    if (!result.hasMore) break;
  }
  const firstMs = performance.now() - started;
  const again = performance.now();
  const second = await syncOnce(deps, { steamId: "", known });
  const secondMs = performance.now() - again;
  const readMessages = native.sent.filter((m) => m.op === "read-many");
  const reads = readMessages.reduce((sum, m) => sum + m.paths.length, 0);
  const lists = native.sent.filter((m) => m.op === "list").length;
  console.log(`first sync: ${taken} runs taken in, ${passes} answer(s), ${Math.round(firstMs)} ms (${native.sent.length} native messages: ${lists} listings, ${reads} files in ${readMessages.length} reads)`);
  console.log(`next check with nothing new: ${second.files.length} files, ${Math.round(secondMs)} ms`);
} finally {
  native.close();
}
