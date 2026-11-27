// What the Safari extension loads must exist where Xcode puts it: Safari's own
// files from WebExtension/, the Chrome extension's from Extension/ (project.yml).
// A missing module stops the whole background script, so this is checked here.

import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { FEATURES, REQUEST_TYPES } from "../../Extension/lib/messages.js";

const WEB = new URL("../WebExtension/", import.meta.url);
const SHARED = new URL("../../Extension/", import.meta.url);
/** Where a file in the built extension comes from. */
const sourceOf = (path) => [new URL(path, WEB), new URL(path, SHARED)].find((url) => existsSync(url));

test("every module the background script imports is in the bundle", () => {
  const seen = new Set();
  const pending = ["background.js"];
  while (pending.length > 0) {
    const file = pending.pop();
    if (seen.has(file)) continue;
    seen.add(file);
    const source = sourceOf(file);
    assert.ok(source, `${file} is imported but neither WebExtension/ nor Extension/ has it`);
    const text = readFileSync(source, "utf8");
    for (const [, spec] of text.matchAll(/^\s*import\s[^"']*["'](\.\/[^"']+)["']/gm)) {
      const dir = file.includes("/") ? file.slice(0, file.lastIndexOf("/") + 1) : "";
      pending.push(new URL(spec, `file:///${dir}`).pathname.slice(1));
    }
  }
  assert.ok(seen.has("lib/live.js"), "the run-you're-on reader is loaded");
});

test("every file the manifest names is in the bundle", () => {
  const manifest = JSON.parse(readFileSync(new URL("manifest.json", WEB), "utf8"));
  const files = [
    manifest.background.service_worker,
    manifest.action.default_popup,
    ...manifest.content_scripts.flatMap((script) => script.js),
    ...Object.values(manifest.icons),
  ];
  for (const file of files) assert.ok(sourceOf(file), `${file} is missing`);
  assert.deepEqual(manifest.content_scripts[0].js, ["safari-shim.js", "content.js"], "the shim runs before the bridge");
});

test("the Safari background answers the live request and tells the page it can", () => {
  const background = readFileSync(new URL("background.js", WEB), "utf8");
  assert.ok(REQUEST_TYPES.includes("live"));
  assert.deepEqual([...FEATURES], ["live"]);
  assert.match(background, /features: FEATURES/);
  assert.match(background, /request\.type === "live"\) return liveOnce\(/);
});
