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
 * Safari refuses native messages ("SFErrorDomain error 3") for a few seconds
 * after about 150 in quick succession; a first sync of 734 runs, one message
 * per file, kept running into it (measured in Safari 26.2). So:
 *   - file reads that lib/sync.js asks for together (it reads eight at a time)
 *     travel as one "read-many" message, up to READS_PER_MESSAGE files;
 *   - at most MAX_IN_FLIGHT messages are out at once;
 *   - a refused message is tried again, with waits long enough to outlast the
 *     refusal (RETRY_DELAYS_MS adds up to more than five seconds).
 */
export const READS_PER_MESSAGE = 16;
export const MAX_IN_FLIGHT = 2;
/** Waits before each retry of a refused message, in ms. */
export const RETRY_DELAYS_MS = Object.freeze([100, 400, 1500, 3500]);

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * @param {SendNative} sendNative
 * @param {{ maxInFlight?: number, retryDelaysMs?: readonly number[] }} [options]
 */
export function createNativeReader(sendNative, { maxInFlight = MAX_IN_FLIGHT, retryDelaysMs = RETRY_DELAYS_MS, readsPerMessage = READS_PER_MESSAGE } = {}) {
  let inFlight = 0;
  /** @type {Array<() => void>} */
  const queue = [];

  /** Runs `job` when fewer than maxInFlight native calls are out. */
  async function inTurn(job) {
    if (inFlight >= maxInFlight) await new Promise((resolve) => queue.push(resolve));
    inFlight += 1;
    try {
      return await job();
    } finally {
      inFlight -= 1;
      const next = queue.shift();
      if (next) next();
    }
  }

  /** One native request, retried when Safari rejects it; null when the native side did not answer. */
  async function call(message) {
    const request = { v: NATIVE_PROTOCOL, ...message };
    for (let attempt = 0; ; attempt += 1) {
      try {
        const reply = await inTurn(() => sendNative(request));
        return reply && typeof reply === "object" && !Array.isArray(reply) ? reply : null;
      } catch {
        if (attempt >= retryDelaysMs.length) return null;
        await sleep(retryDelaysMs[attempt]);
      }
    }
  }

  /** @type {Array<{ path: string, resolve: (result: { ok: true, text: string } | { ok: false }) => void }>} */
  let waitingReads = [];
  let isFlushQueued = false;

  /** Sends the reads asked for so far as one "read-many" message (more than one when there are many). */
  async function flushReads() {
    isFlushQueued = false;
    const group = waitingReads.slice(0, readsPerMessage);
    waitingReads = waitingReads.slice(group.length);
    if (waitingReads.length > 0) queueFlush();
    if (group.length === 0) return;
    const reply = await call({ op: "read-many", paths: group.map((item) => item.path) });
    const answers = reply && reply.ok === true && Array.isArray(reply.files) ? reply.files : [];
    group.forEach((item, index) => {
      const answer = answers[index];
      const isRead = answer && typeof answer === "object" && answer.ok === true && typeof answer.text === "string";
      item.resolve(isRead ? { ok: true, text: answer.text } : { ok: false });
    });
  }

  /** Reads asked for in the same turn of the event loop go together. */
  function queueFlush() {
    if (isFlushQueued) return;
    isFlushQueued = true;
    setTimeout(() => { void flushReads(); }, 0);
  }

  /** One file's text, read together with the others asked for at the same time. */
  function readFile(path) {
    return new Promise((resolve) => {
      waitingReads = [...waitingReads, { path, resolve }];
      queueFlush();
    });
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
    if (!path.endsWith("/")) return readFile(path);
    const reply = await call({ op: "list", path });
    if (!reply || reply.ok !== true || !Array.isArray(reply.entries)) return { ok: false };
    return { ok: true, text: toListingPage(reply.entries) };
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
