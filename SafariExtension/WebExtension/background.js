// SpireVault Sync for Safari: background script.
//
// The same read-only bridge as the Chrome extension's service worker
// (Extension/background.js), with the one difference Safari forces: a web
// extension there cannot open file:// URLs, so files are read by the native
// half of the extension (native.js → SafariWebExtensionHandler.swift), which
// may only read inside ~/Library/Application Support/SlayTheSpire2. The page
// protocol, content.js and everything in lib/ are the Chrome extension's own
// files, copied into the app byte for byte at build time.
//
// It keeps no account data, holds no sign-in, runs no remote code and never
// writes to disk.

import { PROTOCOL, POPUP_TYPES, FEATURES, parsePageRequest, isAllowedOrigin } from "./lib/messages.js";
import { syncOnce, setPastedFolder, forgetFolders, STORE_ROOT } from "./lib/sync.js";
import { liveOnce } from "./lib/live.js";
import { createNativeReader } from "./native.js";

const api = globalThis.browser ?? globalThis.chrome;
const manifest = api.runtime.getManifest();
/** The SpireVault origins, exactly as the manifest lists them for the bridge. */
const APP_PATTERNS = manifest.content_scripts[0].matches;
const APP_HOME = "https://app.spirevault.app/";
/** Safari sends every native message to this extension's own app, whatever the name; this one is for readers. */
const NATIVE_APP = "com.coreycrooks.spirevault.sync";

const STORE_LAST_SYNC = "lastSync.v1";
/** A page may ask for the app window again only after this long. */
const SETTINGS_REOPEN_MS = 5_000;
/** Sync requests wait in line (two tabs asking at once is normal); more than this is not SpireVault. */
const MAX_WAITING_SYNCS = 4;

const native = createNativeReader((message) => api.runtime.sendNativeMessage(NATIVE_APP, message));

const store = {
  get: async (key) => (await api.storage.local.get(key))[key],
  set: (key, value) => api.storage.local.set({ [key]: value }),
  remove: (key) => api.storage.local.remove(key),
};

/**
 * What lib/sync.js needs. The native side can read exactly one folder, so
 * that is the folder lib/sync.js starts from; it never has to search the
 * computer's user folders the way the Chrome extension does.
 */
async function deps() {
  const folder = await native.folderStatus();
  if (folder.rootUrl) await store.set(STORE_ROOT, folder.rootUrl);
  return { readUrl: native.readUrl, store, os: "mac" };
}

/**
 * What a page is told: that the extension is here, and whether it may read
 * files. "fileAccess" keeps the Chrome extension's name: in Safari it is
 * false only when the app's native half does not answer or is refused the
 * folder, never because a switch is off.
 */
async function status() {
  const folder = await native.folderStatus();
  const fileAccess = folder.reachable && folder.state !== "denied";
  return { ok: true, protocol: PROTOCOL, version: manifest.version, features: FEATURES, fileAccess, os: "mac" };
}

/** What the popup shows on top of that: the last sync, the folder it read, and whether the game has saved yet. */
async function popupStatus() {
  const [base, lastSync, folder] = await Promise.all([status(), store.get(STORE_LAST_SYNC), native.folderStatus()]);
  return {
    ...base,
    folderState: folder.state,
    lastSync: lastSync && typeof lastSync === "object" ? lastSync : null,
  };
}

let settingsOpenedAt = 0;

/**
 * Safari has no per-extension switch to show, so "open settings" opens
 * SpireVault Sync's own window, which says what is wrong and how to fix it.
 */
async function openSettings() {
  if (Date.now() - settingsOpenedAt < SETTINGS_REOPEN_MS) return { ok: true };
  settingsOpenedAt = Date.now();
  return (await native.openApp()) ? { ok: true } : { ok: false, reason: "failed" };
}

/** True when the tab shows SpireVault (Safari reports a tab's URL only on sites the extension is allowed on). */
function isAppTab(tab) {
  try { return isAllowedOrigin(new URL(tab.url || "").origin, APP_PATTERNS); }
  catch { return false; }
}

/** Open SpireVault tabs. Safari does not always filter tabs.query by URL, so every tab is checked here. */
async function appTabs() {
  try { return (await api.tabs.query({})).filter(isAppTab); }
  catch { return []; }
}

/** Brings the player's SpireVault tab to the front. Returns false when none is open. */
async function focusAppTab() {
  const tabs = await appTabs();
  const tab = tabs.find((t) => t.active) || tabs[0];
  if (!tab || tab.id == null) return false;
  await api.tabs.update(tab.id, { active: true });
  if (tab.windowId != null) await api.windows.update(tab.windowId, { focused: true });
  return true;
}

async function openApp() {
  if (!(await focusAppTab())) await api.tabs.create({ url: APP_HOME });
  return { ok: true };
}

async function handlePageRequest(request) {
  if (request.type === "status") return status();
  if (request.type === "open-settings") return openSettings();
  const folder = await native.folderStatus();
  // Refused the folder: setup is not done. No answer at all, even after retries: try again later.
  if (folder.reachable && folder.state === "denied") return { ok: false, reason: "no-file-access" };
  if (!folder.reachable) return { ok: false, reason: "busy" };
  if (request.type === "set-folder") {
    const result = await setPastedFolder(await deps(), request.path);
    return result.ok ? { ok: true } : result;
  }
  if (request.type === "forget-folder") return forgetFolders(await deps());
  // The run in progress: one small file, read only when it changed. Not queued behind a long sync.
  if (request.type === "live") return liveOnce(await deps(), request);
  return inLine(async () => {
    const result = await syncOnce(await deps(), request);
    if (!result.ok) return result;
    // The folder's path (it holds the computer's user name) stays in the extension, for the popup.
    const { folder: path, ...forPage } = result;
    await store.set(STORE_LAST_SYNC, { at: Date.now(), runFiles: result.runFiles, folder: path });
    return forPage;
  });
}

let syncLine = Promise.resolve();
let waitingSyncs = 0;

/** Runs sync jobs one after another, so a burst of requests cannot read the folder many times at once. */
function inLine(job) {
  if (waitingSyncs >= MAX_WAITING_SYNCS) return Promise.resolve({ ok: false, reason: "busy" });
  waitingSyncs += 1;
  const result = syncLine.then(job).finally(() => { waitingSyncs -= 1; });
  syncLine = result.catch(() => {});
  return result;
}

/** Who sent this: a SpireVault tab's top frame, this extension's own popup, or nobody we answer. */
function senderKind(sender) {
  if (!sender || sender.id !== api.runtime.id) return "";
  // The extension's own pages: the toolbar popup.
  if (typeof sender.url === "string" && sender.url.startsWith(api.runtime.getURL(""))) return "popup";
  // Top frame only. Safari may leave frameId out; content.js runs in top frames only anyway (no all_frames).
  if (!sender.tab || (sender.frameId !== undefined && sender.frameId !== 0)) return "";
  const origin = sender.origin || (() => { try { return new URL(sender.url || "").origin; } catch { return ""; } })();
  return isAllowedOrigin(origin, APP_PATTERNS) ? "page" : "";
}

api.runtime.onMessage.addListener((message, sender, sendResponse) => {
  const kind = senderKind(sender);
  if (!kind) return false;
  let work;
  if (kind === "popup") {
    const type = message && typeof message === "object" ? message.type : "";
    if (!POPUP_TYPES.includes(type)) return false;
    work = type === "status" ? popupStatus() : type === "open-app" ? openApp() : openSettings();
  } else {
    const request = parsePageRequest(message);
    work = request ? handlePageRequest(request) : Promise.resolve({ ok: false, reason: "bad-request" });
  }
  // Safari has delivered replies either through sendResponse or through a returned promise,
  // depending on version (Apple Developer Forums 659681, 721761): give both; the first one counts.
  const reply = work.then((value) => value, () => ({ ok: false, reason: "failed" }));
  reply.then(sendResponse);
  return reply;
});

// ── Keeping open tabs connected ───────────────────────────────────────────
//
// A SpireVault tab that was open before the extension was turned on (or
// before Safari was allowed on the site) has no bridge in it. Put it there
// once per start, so setup never needs a reload.

async function injectIntoOpenTabs() {
  for (const tab of await appTabs()) {
    if (tab.id == null) continue;
    try {
      await api.scripting.executeScript({ target: { tabId: tab.id }, files: ["safari-shim.js", "content.js"] });
    } catch {
      // Not allowed on that site yet, still loading, or just closed: its own load adds the bridge.
    }
  }
}

api.runtime.onInstalled.addListener(async (details) => {
  if (details.reason !== "install") return;
  // Just turned on in Safari Settings: go back to SpireVault, where Safari
  // asks to allow the extension on the site. That is the last step.
  await openApp();
});

injectIntoOpenTabs().catch(() => { /* retried on the next start */ });
