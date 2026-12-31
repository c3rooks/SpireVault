// run-links.js
// =========================================================================
// Links to one run that open for anyone (app.spirevault.app/r/<id>).
//
// Making a link sends that one run, its history and its picture to the
// server, under a random id. The page it opens never says whose run it is.
// The server half is Backend/src/run-links.ts; the link preview is
// Web/functions/r/[id].js.
//
// No DOM and no session handling: script.js passes the headers and draws the
// picture. Web/scripts/verify-run-link-page.mjs loads this into Node.
// =========================================================================

import { fromWire, toWire } from "./cloud-run-wire.js?v=26";
import { readRunLog } from "./run-log.js?v=24";

const LINK_ID = /^[2-9A-HJ-NP-Za-km-z]{12}$/;
const PATH = /^\/r\/([2-9A-HJ-NP-Za-km-z]{12})\/?$/;
const API = "/api/run-links";

/** @param {string} pathname @returns {string} the link's id, or "" */
export function sharedRunId(pathname) {
  return PATH.exec(String(pathname || ""))?.[1] ?? "";
}

/** Whether an address was meant to be a shared run, even a broken one. @param {string} pathname */
export function isSharedRunPath(pathname) {
  return /^\/r(\/|$)/.test(String(pathname || ""));
}

/** @param {string} origin @param {string} id */
export function runLinkUrl(origin, id) {
  return `${origin}/r/${id}`;
}

/** What a failure means, in words for a toast. @param {number} status @param {string} error */
function reasonFor(status, error) {
  if (error === "blocked") return "blocked";
  if (status === 401 || status === 403) return "signin";
  if (status === 429) return error === "daily_limit" ? "tomorrow" : "wait";
  if (error === "too_many_links") return "full";
  return "failed";
}

/**
 * Make the link to a run (or get the one it already has).
 * @param {any} run a loaded run @param {Blob|null} picture the 1200×630 JPEG, when it could be drawn
 * @param {{ headers: Record<string, string>, fetch?: typeof fetch }} options
 * @returns {Promise<{ ok: true, id: string } | { ok: false, reason: "signin"|"blocked"|"wait"|"tomorrow"|"full"|"failed" }>}
 */
export async function createRunLink(run, picture, { headers, fetch: send = fetch }) {
  const form = new FormData();
  // The history goes once: whole where this device has it, else the Steam copy's line.
  form.set("run", JSON.stringify(toWire(run?.log ? { ...run, history: undefined } : run)));
  if (run?.log) form.set("log", run.log);
  if (picture) form.set("picture", picture, "run.jpg");
  try {
    const res = await send(API, { method: "POST", headers, body: form });
    const body = await res.json().catch(() => null);
    if (!res.ok || !LINK_ID.test(body?.id ?? "")) return { ok: false, reason: reasonFor(res.status, body?.error) };
    return { ok: true, id: body.id };
  } catch {
    return { ok: false, reason: "failed" };
  }
}

/** The signed-in player's links, run id to link id; null when they cannot be read. */
export async function myRunLinks({ headers, fetch: send = fetch }) {
  try {
    const res = await send(API, { headers });
    const links = res.ok ? (await res.json())?.links : null;
    if (!links || typeof links !== "object") return null;
    return new Map(Object.entries(links).filter(([, id]) => LINK_ID.test(String(id))));
  } catch {
    return null;
  }
}

/** Stop a link. @param {string} id @returns {Promise<boolean>} */
export async function removeRunLink(id, { headers, fetch: send = fetch }) {
  try {
    const res = await send(`${API}/${id}`, { method: "DELETE", headers });
    return res.ok || res.status === 404;
  } catch {
    return false;
  }
}

/** @param {unknown} value */
function dateOrNull(value) {
  const date = value ? new Date(/** @type {any} */ (value)) : null;
  return date && !Number.isNaN(date.getTime()) ? date : null;
}

/**
 * A shared run in the shape the app loads.
 * @param {string} id
 * @returns {Promise<{ ok: true, run: any } | { ok: false, reason: "gone"|"failed" }>}
 */
export async function loadSharedRun(id, { fetch: send = fetch } = {}) {
  if (!LINK_ID.test(id)) return { ok: false, reason: "gone" };
  try {
    const res = await send(`${API}/${id}`);
    if (res.status === 404) return { ok: false, reason: "gone" };
    const link = res.ok ? await res.json() : null;
    if (!link?.run?.character) return { ok: false, reason: "failed" };
    const run = fromWire(link.run);
    return {
      ok: true,
      run: {
        ...run,
        startedAt: dateOrNull(run.startedAt),
        endedAt: dateOrNull(run.endedAt),
        ...(readRunLog(link.log) ? { log: link.log } : {}),
      },
    };
  } catch {
    return { ok: false, reason: "failed" };
  }
}
