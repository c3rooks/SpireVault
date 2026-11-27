// SpireVault Sync for Safari: the save folder, read through the app.
//
// Safari gives web extensions no file:// access, so the native half of the
// extension (Extension/SafariWebExtensionHandler.swift, rules in
// SaveReader/) does the reading, and only inside the game's own folder. This
// module turns lib/sync.js's readUrl(file: URL) calls into native "list" and
// "read" requests, and writes folder answers in the listing format
// lib/listing.js reads, so everything in lib/ runs unchanged in both browsers.
// Pure: the background script passes in how to reach the native side.

/** The version of the messages in SaveReader/Sources/SaveReader/NativeEndpoint.swift. */
export const NATIVE_PROTOCOL = 1;

/** Longest path the native side accepts (SaveFolderPolicy.maxPathBytes). */
const MAX_PATH_CHARS = 4096;

/**
 * @typedef {(message: object) => Promise<any>} SendNative browser.runtime.sendNativeMessage, bound
 * @typedef {{ name: string, dir: boolean, size: number, mtime: number }} NativeEntry
 * @typedef {"ready" | "missing" | "denied"} FolderState
 */

/** A file: URL from lib/paths.js as the absolute path the native side checks; null for anything else. */
export function pathFromFileUrl(url) {
  if (typeof url !== "string" || !url.startsWith("file:///") || url.length > MAX_PATH_CHARS * 3) return null;
  let path;
  try { path = decodeURIComponent(url.slice("file://".length)); } catch { return null; }
  // eslint-disable-next-line no-control-regex
  if (path.length > MAX_PATH_CHARS || /[\u0000-\u001f\u007f]/.test(path)) return null;
  return path;
}

/**
 * The game folder as the file: URL lib/paths.js would build for it
 * ("Application%20Support", ending in "/"), or "" when the path is not absolute.
 */
export function fileUrlFromPath(path) {
  if (typeof path !== "string" || !path.startsWith("/") || path.length > MAX_PATH_CHARS) return "";
  const trimmed = path.replace(/\/+$/, "");
  try {
    return `file://${trimmed.split("/").map(encodeURIComponent).join("/")}/`;
  } catch {
    return "";
  }
}

/** One native entry as a row lib/listing.js accepts, or "" when it is not well formed. */
function listingRow(entry) {
  if (!entry || typeof entry !== "object") return "";
  const { name, dir, size, mtime } = entry;
  if (typeof name !== "string" || typeof dir !== "boolean") return "";
  if (!Number.isSafeInteger(size) || size < 0 || !Number.isSafeInteger(mtime) || mtime < 0) return "";
  let escaped;
  try { escaped = encodeURIComponent(name); } catch { return ""; }
  return `<script>addRow(${JSON.stringify(name)},${JSON.stringify(escaped)},${dir ? 1 : 0},${size},"",${mtime},"");</script>`;
}

/**
 * Native folder entries written as the listing page Chromium makes for a
 * file:// folder, which is what lib/listing.js parses. Names are checked
 * again there (isSafeEntryName); malformed entries are dropped here.
 * @param {NativeEntry[]} entries
 */
export function toListingPage(entries) {
  const rows = Array.isArray(entries) ? entries.map(listingRow).filter(Boolean) : [];
  return [
    "<script>function addRow() {}\nfunction onHasParentDirectory() {}</script>",
    "<script>onHasParentDirectory();</script>",
    ...rows,
    "",
  ].join("\n");
}

/**
 * @param {SendNative} sendNative
 */
export function createNativeReader(sendNative) {
  /** One native request; null when the native side did not answer. */
  async function call(message) {
    try {
      const reply = await sendNative({ v: NATIVE_PROTOCOL, ...message });
      return reply && typeof reply === "object" && !Array.isArray(reply) ? reply : null;
    } catch {
      return null;
    }
  }

  /**
   * The readUrl lib/sync.js takes: a folder URL (ending in "/") answers with
   * a listing page, a file URL with the file's text.
   * @param {string} url
   * @returns {Promise<{ ok: true, text: string } | { ok: false }>}
   */
  async function readUrl(url) {
    const path = pathFromFileUrl(url);
    if (!path) return { ok: false };
    const isFolder = path.endsWith("/");
    const reply = await call({ op: isFolder ? "list" : "read", path });
    if (!reply || reply.ok !== true) return { ok: false };
    if (isFolder) return Array.isArray(reply.entries) ? { ok: true, text: toListingPage(reply.entries) } : { ok: false };
    return typeof reply.text === "string" ? { ok: true, text: reply.text } : { ok: false };
  }

  /**
   * Whether the native side answers, and the one folder it may read.
   * `rootUrl` is "" when it did not answer.
   * @returns {Promise<{ reachable: boolean, state: FolderState, rootUrl: string, folder: string }>}
   */
  async function folderStatus() {
    const reply = await call({ op: "status" });
    const rootUrl = reply && reply.ok === true ? fileUrlFromPath(reply.root) : "";
    if (!rootUrl) return { reachable: false, state: "denied", rootUrl: "", folder: "" };
    const state = ["ready", "missing", "denied"].includes(reply.state) ? reply.state : "denied";
    return { reachable: true, state, rootUrl, folder: reply.root.replace(/\/+$/, "") };
  }

  /** Opens SpireVault Sync's own window (the containing app). */
  async function openApp() {
    const reply = await call({ op: "open-app" });
    return Boolean(reply && reply.ok === true);
  }

  return { readUrl, folderStatus, openApp };
}
