#!/usr/bin/env node
/**
 * Offline checks for "Your runs" at the top of Settings (lib/sync-settings.js):
 * which way runs can reach SpireVault on each device, and what the card says
 * and offers at each point of setting up SpireVault Sync.
 *
 * Run: node Web/scripts/verify-sync-settings.mjs   (part of `make preflight`)
 */

import assert from "node:assert/strict";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const WEB = join(dirname(fileURLToPath(import.meta.url)), "..");
const S = await import(pathToFileURL(join(WEB, "lib", "sync-settings.js")).href);

let passed = 0;
function check(label, fn) {
  try {
    fn();
    passed++;
  } catch (err) {
    console.error(`\n  FAILED: ${label}\n  ${err.message}\n`);
    process.exitCode = 1;
  }
}

const UA = {
  chromeMac: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/157.0.0.0 Safari/537.36",
  edgeWin: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/157.0.0.0 Safari/537.36 Edg/157.0.0.0",
  safariMac: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.2 Safari/605.1.15",
  safariOld: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15",
  firefoxMac: "Mozilla/5.0 (Macintosh; Intel Mac OS X 14.1; rv:133.0) Gecko/20100101 Firefox/133.0",
  iphone: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1",
  android: "Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/157.0.0.0 Mobile Safari/537.36",
};
const STORE = "https://chromewebstore.google.com/detail/bddnnhbbkhjchdnnknfndjfmojabgnfh";
const states = (model) => model.steps.map((s) => s.state);

// ---- which device ---------------------------------------------------------------

check("each device gets its own way in", () => {
  assert.equal(S.platformFor({ userAgent: UA.chromeMac }), "chromium");
  assert.equal(S.platformFor({ userAgent: UA.edgeWin }), "chromium");
  assert.equal(S.platformFor({ userAgent: UA.safariMac }), "safari-mac");
  assert.equal(S.platformFor({ userAgent: UA.safariOld }), "safari-old", "SpireVault Sync for Safari needs 18.4");
  assert.equal(S.platformFor({ userAgent: UA.firefoxMac }), "firefox");
  assert.equal(S.platformFor({ userAgent: UA.iphone }), "ios");
  assert.equal(S.platformFor({ userAgent: UA.safariMac, maxTouchPoints: 5 }), "ios", "an iPad asks for the desktop site");
  assert.equal(S.platformFor({ userAgent: UA.android }), "android");
  assert.equal(S.platformFor({ userAgent: UA.chromeMac }, { isDesktopHost: true }), "desktop-app");
});

check("the browser is named the way its player calls it", () => {
  assert.equal(S.browserName({ userAgent: UA.chromeMac }), "Chrome");
  assert.equal(S.browserName({ userAgent: UA.edgeWin }), "Edge");
  assert.equal(S.browserName({ userAgent: UA.safariMac }), "Safari");
  assert.equal(S.browserName({ userAgent: UA.chromeMac, userAgentData: { brands: [{ brand: "Brave" }, { brand: "Chromium" }] } }), "your browser");
});

// ---- Chrome, Edge, Brave, Arc, Opera: the three steps ---------------------------

check("not set up: step one is the store, one click", () => {
  const m = S.cardModel({ platform: "chromium", phase: "absent", browser: "Chrome", storeUrl: STORE });
  assert.equal(m.view, "steps");
  assert.deepEqual([m.tone, m.chip], ["off", "Off"]);
  assert.deepEqual(states(m), ["now", "todo", "todo"]);
  assert.deepEqual(m.steps[0].action, { kind: "link", label: "Add to Chrome", href: STORE });
  assert.equal(m.steps[1].action, null, "no switch button before the extension is there");
});

check("in Edge, the button names the store it opens", () => {
  const m = S.cardModel({ platform: "chromium", phase: "absent", browser: "Edge", storeUrl: STORE, store: "chrome" });
  assert.equal(m.steps[0].action.label, "Get it from the Chrome Web Store");
  assert.match(m.steps[0].text, /works in Edge/);
});

check("once Edge has its own listing, Edge users get it from Edge Add-ons", () => {
  const EDGE = "https://microsoftedge.microsoft.com/addons/detail/example";
  const m = S.cardModel({ platform: "chromium", phase: "absent", browser: "Edge", storeUrl: EDGE, store: "edge" });
  assert.deepEqual(m.steps[0].action, { kind: "link", label: "Get it for Edge", href: EDGE });
  assert.match(m.steps[0].text, /^Free in Microsoft Edge Add-ons\./);
});

check("added but the switch is off: one step left, the switch drawn, a button to open it", () => {
  const m = S.cardModel({ platform: "chromium", phase: "needs-switch", storeUrl: STORE });
  assert.deepEqual([m.tone, m.chip], ["warn", "One step left"]);
  assert.deepEqual(states(m), ["done", "now", "todo"]);
  assert.equal(m.steps[1].showSwitch, true);
  assert.deepEqual(m.steps[1].action, { kind: "open-switch", label: "Open the switch" });
});

check("reading: the last step says so, in the checking color", () => {
  const m = S.cardModel({ platform: "chromium", phase: "reading" });
  assert.equal(m.tone, "checking");
  assert.deepEqual(states(m), ["done", "done", "now"]);
  assert.equal(m.steps[2].text, "Reading your saves…");
});

check("saves not found: a field for the path, with this system's usual place as the hint", () => {
  const mac = S.cardModel({ platform: "chromium", phase: "no-folder", os: "mac" });
  assert.equal(mac.chip, "Can't find your saves");
  assert.equal(mac.steps[2].folderForm.placeholder, "~/Library/Application Support/SlayTheSpire2");
  assert.equal(S.cardModel({ platform: "chromium", phase: "no-folder", os: "win" }).steps[2].folderForm.placeholder, "%APPDATA%\\SlayTheSpire2");
});

check("signed in as an account with no saves here: says which account to use", () => {
  const m = S.cardModel({ platform: "chromium", phase: "no-account" });
  assert.equal(m.chip, "Another Steam account");
  assert.match(m.steps[2].text, /Sign in with the account you play on/);
});

check("paused after clearing: says why, and offers to turn it back on", () => {
  const m = S.cardModel({ platform: "chromium", phase: "paused" });
  assert.match(m.lead, /cleared your runs/);
  assert.deepEqual(m.steps[2].action, { kind: "resume", label: "Turn auto-sync back on" });
});

check("connected: how many runs, when, and the run-you're-on switch", () => {
  const now = Date.UTC(2026, 10, 27, 12);
  const m = S.cardModel({ platform: "chromium", phase: "connected", lastOkAt: now - 3 * 60_000, runCount: 734, profiles: 3, hasLive: true, isLiveOn: true, now });
  assert.equal(m.view, "connected");
  assert.deepEqual([m.tone, m.chip], ["ok", "On"]);
  assert.match(m.lead, /^Synced 3 min ago · 734 runs\./);
  assert.deepEqual(m.details.map((d) => d.key), ["folder", "often", "live"]);
  assert.equal(m.details[0].foot, "3 save profiles, all read");
  assert.equal(m.details[2].toggle, true);
  assert.equal(S.cardModel({ platform: "chromium", phase: "connected", hasLive: true, isLiveOn: false }).details[2].value, "Hidden");
});

check("connected with the first release of the extension: no switch, it updates by itself", () => {
  const m = S.cardModel({ platform: "chromium", phase: "connected", hasLive: false, browser: "Chrome" });
  assert.equal(m.details[2].toggle, undefined);
  assert.equal(m.details[2].value, "Next update");
  assert.match(m.details[2].foot, /Chrome updates SpireVault Sync by itself/);
});

// ---- everywhere else ---------------------------------------------------------------

const MAC_APP = "https://spirevault.app/safari";

check("Safari, not set up: get the app, turn it on in Safari's Extensions settings, allow it on this site", () => {
  const m = S.cardModel({ platform: "safari-mac", phase: "absent", storeUrl: MAC_APP, host: "app.spirevault.app" });
  assert.deepEqual(m.steps.map((s) => s.key), ["install", "enable", "allow", "done"]);
  assert.deepEqual(states(m), ["now", "todo", "todo", "todo"]);
  assert.deepEqual(m.steps[0].action, { kind: "link", label: "Download for Mac", href: MAC_APP });
  assert.match(m.steps[0].text, /open it once\. Already have it\? Go on to step 2\./);
  assert.match(m.steps[1].text, /Safari > Settings > Extensions and tick SpireVault Sync/, "where to turn it on, in Safari's words");
  assert.match(m.steps[2].text, /Always Allow on This Website/);
  assert.match(m.steps[2].hint, /^No button\? In Safari > Settings > Websites, choose SpireVault Sync on the left and set app\.spirevault\.app to Allow\.$/, "what to do when the toolbar button is hidden");
  assert.ok(m.steps.every((s) => s.showSwitch === undefined), "no Chrome switch in Safari");
});

check("Safari on a test address: the fallback names that address", () => {
  const m = S.cardModel({ platform: "safari-mac", phase: "absent", storeUrl: MAC_APP, host: "127.0.0.1:8850" });
  assert.match(m.steps[2].hint, /set 127\.0\.0\.1:8850 to Allow/);
});

check("Safari with no download address yet: no dead button", () => {
  assert.equal(S.cardModel({ platform: "safari-mac", phase: "absent", storeUrl: "" }).steps[0].action, null);
});

check("Safari, the app can't read the folder: the app says what to fix", () => {
  const m = S.cardModel({ platform: "safari-mac", phase: "needs-switch" });
  assert.deepEqual([m.tone, m.chip], ["warn", "Needs a look"]);
  assert.deepEqual(states(m), ["done", "done", "now", "todo"]);
  assert.deepEqual(m.steps[2].action, { kind: "open-switch", label: "Open SpireVault Sync" });
});

check("Safari, no saves yet: no folder to paste (it reads only the game's own folder)", () => {
  const m = S.cardModel({ platform: "safari-mac", phase: "no-folder", os: "mac" });
  assert.equal(m.steps[3].folderForm, undefined);
  assert.match(m.steps[3].text, /no Slay the Spire 2 saves on this Mac yet/);
});

check("Safari, connected: the same facts as Chrome", () => {
  const m = S.cardModel({ platform: "safari-mac", phase: "connected", runCount: 735, hasLive: false });
  assert.equal(m.view, "connected");
  assert.match(m.lead, /735 runs/);
  assert.equal(m.details[2].foot, "Comes with the next SpireVault Sync for Mac");
});

// ---- every way in, on every device ------------------------------------------------

const LINKS = { chrome: STORE, safari: MAC_APP, apps: "https://spirevault.app/download" };
const ALL_PLATFORMS = ["chromium", "safari-mac", "safari-old", "desktop-app", "ios", "android", "firefox", "other"];
const ALL_PHASES = ["absent", "needs-switch", "reading", "connected", "unsupported"];

check("every device, at every point of setup, lists every way in: Chrome, Safari, the apps, a phone", () => {
  for (const platform of ALL_PLATFORMS) {
    for (const phase of ALL_PHASES) {
      const m = S.cardModel({ platform, phase, links: LINKS, host: "app.spirevault.app" });
      assert.deepEqual(m.ways.map((w) => w.key), ["chrome", "safari", "apps", "phone"], `${platform}/${phase}`);
      assert.ok(m.ways.every((w) => w.steps.length >= 2), `${platform}/${phase}: every way says how to set it up`);
    }
  }
});

check("the Chrome extension is offered with its store link and its switch, even in Safari", () => {
  for (const platform of ["safari-mac", "firefox", "ios", "desktop-app"]) {
    const chrome = S.cardModel({ platform, phase: "absent", links: LINKS }).ways[0];
    assert.equal(chrome.isHere, false, platform);
    assert.deepEqual(chrome.link, { label: "Add to Chrome", href: STORE }, platform);
    assert.match(chrome.steps.join(" "), /Chrome Web Store/);
    assert.match(chrome.steps.join(" "), /Allow access to file URLs/);
  }
});

check("Safari's way says where to download, where to turn it on, and how to allow it", () => {
  const safari = S.cardModel({ platform: "chromium", phase: "connected", links: LINKS, host: "app.spirevault.app" }).ways[1];
  assert.deepEqual(safari.link, { label: "Download for Mac", href: MAC_APP });
  assert.deepEqual(safari.steps, S.safariHow("app.spirevault.app"), "the same words as Safari's own steps");
  assert.match(safari.steps[1], /Safari > Settings > Extensions/);
});

check("this device's own way is marked, and only that one", () => {
  const here = (platform) => S.cardModel({ platform, phase: "absent", links: LINKS }).ways.filter((w) => w.isHere).map((w) => w.key);
  assert.deepEqual(here("chromium"), ["chrome"]);
  assert.deepEqual(here("safari-mac"), ["safari"]);
  assert.deepEqual(here("safari-old"), ["safari"]);
  assert.deepEqual(here("desktop-app"), ["apps"]);
  assert.deepEqual(here("ios"), ["phone"]);
  assert.deepEqual(here("firefox"), []);
});

check("no way offers a dead link: without an address there is no button", () => {
  const ways = S.cardModel({ platform: "firefox", phase: "unsupported", links: {} }).ways;
  assert.ok(ways.every((w) => w.link === null));
});

check("older Safari: says it needs 18.4, and offers Refresh", () => {
  const m = S.cardModel({ platform: "safari-old", phase: "unsupported" });
  assert.equal(m.chip, "Needs Safari 18.4");
  assert.deepEqual(m.action, { kind: "refresh", label: "Refresh now" });
});

check("the desktop apps need nothing", () => {
  const m = S.cardModel({ platform: "desktop-app", phase: "unsupported", runCount: 12 });
  assert.deepEqual([m.view, m.tone], ["note", "ok"]);
  assert.equal(m.note, "12 runs loaded from your saves.");
});

check("a phone: runs come from the Steam copy; signed out, a sign-in button", () => {
  const out = S.cardModel({ platform: "ios", phase: "unsupported", isSignedIn: false });
  assert.deepEqual(out.action, { kind: "sign-in", label: "Sign in with Steam" });
  const signedIn = S.cardModel({ platform: "android", phase: "unsupported", isSignedIn: true, runCount: 5 });
  assert.equal(signedIn.tone, "ok");
  assert.equal(signedIn.note, "5 runs from your Steam copy.");
});

check("Firefox: says it can't, what can, and offers Refresh", () => {
  const m = S.cardModel({ platform: "firefox", phase: "unsupported" });
  assert.match(m.lead, /^Firefox can't run SpireVault Sync yet\./);
  assert.deepEqual(m.action, { kind: "refresh", label: "Refresh now" });
});

check("every card leads with the same title and says one state", () => {
  for (const platform of ["chromium", "safari-mac", "safari-old", "desktop-app", "ios", "firefox", "other"]) {
    const m = S.cardModel({ platform, phase: "absent" });
    assert.equal(m.title, "Your runs, by themselves");
    assert.ok(["ok", "warn", "checking", "off"].includes(m.tone), `${platform}: ${m.tone}`);
    assert.ok(m.chip && m.lead, platform);
  }
});

if (!process.exitCode) console.log(`✓ Settings sync card checks passed (${passed})`);
