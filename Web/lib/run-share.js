// run-share.js
// =========================================================================
// "Copy link" on a run: make the link (lib/run-links.js), put it on the
// clipboard inside the tap, and say what happened in the strip above the run
// page's buttons, where the link can also be stopped.
// =========================================================================

import { createRunLink, myRunLinks, removeRunLink, runLinkUrl } from "./run-links.js?v=24";
import { shareHtml } from "./run-page-view.js?v=27";

/** Drawing the picture waits on art; without it the link still works. */
const PICTURE_TIMEOUT_MS = 6_000;

/**
 * Put text that is still on its way on the clipboard. WebKit only allows it
 * while the tap is "now", so the promise itself is handed over; browsers that
 * want finished text get it second.
 * @param {Promise<string>} text @returns {Promise<boolean>}
 */
async function copyLater(text) {
  if (typeof ClipboardItem !== "undefined" && navigator.clipboard?.write) {
    try {
      await navigator.clipboard.write([new ClipboardItem({ "text/plain": text.then((t) => new Blob([t], { type: "text/plain" })) })]);
      return true;
    } catch { /* tried as finished text below */ }
  }
  try {
    await navigator.clipboard.writeText(await text);
    return true;
  } catch {
    return false;
  }
}

/** @param {Promise<Blob|null>} drawing */
function inTime(drawing) {
  const late = new Promise((resolve) => { setTimeout(() => resolve(null), PICTURE_TIMEOUT_MS); });
  return Promise.race([drawing.catch(() => null), late]);
}

/**
 * @param {{ account: () => string, headers: () => Record<string, string>, isSample: () => boolean, signIn: (runId: string) => void,
 *           drawPicture: (run: any) => Promise<Blob|null>, track: (name: string) => void }} app
 *   account: the signed-in Steam ID, "" when signed out
 */
export function createRunSharing(app) {
  /** Links by run id, for one account. */
  let links = new Map();
  let owner = "";
  /** @type {Promise<void>|null} */
  let loading = null;
  /** Runs whose link was made on this page: their picture and history are up to date. */
  const fresh = new Set();
  /** @type {Map<string, Promise<{ ok: true, id: string } | { ok: false, reason: string }>>} */
  const making = new Map();
  /** @type {{ run: any, slot: HTMLElement } | null} */
  let shown = null;
  /** What there was to say about a run whose page was not open: said when it opens. */
  let unsaid = null;

  const paint = (run, share) => {
    if (!shown || shown.run.id !== run.id || !shown.slot.isConnected) {
      unsaid = { runId: run.id, share };
      return;
    }
    unsaid = null;
    shown.slot.innerHTML = shareHtml(share);
    shown.slot.dataset.state = share.state;
    shown.slot.hidden = false;
  };

  function forAccount() {
    if (owner === app.account()) return;
    owner = app.account();
    links = new Map();
    fresh.clear();
    loading = null;
  }

  function load() {
    forAccount();
    if (!owner) return Promise.resolve();
    const asked = owner;
    loading ??= myRunLinks({ headers: app.headers() }).then((found) => {
      if (owner !== asked) return;
      if (found) links = new Map([...found, ...links]);
      else loading = null; // asked again when the next run opens
    });
    return loading;
  }

  function make(run) {
    const id = links.get(run.id);
    if (id && fresh.has(run.id)) return Promise.resolve({ ok: true, id });
    const going = making.get(run.id);
    if (going) return going;
    const asked = owner;
    const next = inTime(app.drawPicture(run))
      .then((picture) => createRunLink(run, picture, { headers: app.headers() }))
      .then((made) => {
        if (made.ok && owner === asked) { links = new Map(links).set(run.id, made.id); fresh.add(run.id); }
        return made;
      })
      .finally(() => making.delete(run.id));
    making.set(run.id, next);
    return next;
  }

  return {
    /** Point the strip at the run whose page is open; shows its link when it has one. */
    async open(run, slot) {
      shown = { run, slot };
      const waiting = unsaid?.runId === run.id ? unsaid.share : null;
      unsaid = null;
      if (waiting) {
        // "Link copied" was true when it was pressed, not now.
        paint(run, waiting.copied ? { ...waiting, copied: undefined } : waiting);
        return;
      }
      await load();
      const id = links.get(run.id);
      if (id && !making.has(run.id) && slot.hidden) paint(run, { state: "ready", url: runLinkUrl(location.origin, id) });
    },
    close() { shown = null; },
    /** @returns {Promise<"copied"|"shown"|"signin"|"sample"|"trouble">} */
    async copy(run) {
      forAccount();
      if (app.isSample()) { paint(run, { state: "sample", canSignIn: !owner }); return "sample"; }
      if (!owner) { paint(run, { state: "signin" }); return "signin"; }
      if (!fresh.has(run.id)) paint(run, { state: "making" });
      const made = make(run);
      const url = made.then((link) => {
        if (!link.ok) throw new Error(link.reason);
        return runLinkUrl(location.origin, link.id);
      });
      url.catch(() => undefined);
      const isCopied = await copyLater(url);
      const link = await made;
      if (!link.ok) {
        paint(run, link.reason === "signin" ? { state: "signin" } : { state: "trouble", reason: link.reason });
        return link.reason === "signin" ? "signin" : "trouble";
      }
      paint(run, { state: "ready", url: runLinkUrl(location.origin, link.id), copied: isCopied });
      app.track("run_link_copy");
      return isCopied ? "copied" : "shown";
    },
    async stop(run) {
      const id = links.get(run.id);
      if (!id) return;
      if (!(await removeRunLink(id, { headers: app.headers() }))) {
        paint(run, { state: "ready", url: runLinkUrl(location.origin, id), stopFailed: true });
        return;
      }
      const left = new Map(links);
      left.delete(run.id);
      links = left;
      fresh.delete(run.id);
      paint(run, { state: "stopped" });
      app.track("run_link_stop");
    },
    /** From a sample run there is nothing of theirs to come back to. */
    signIn(run) { app.signIn(app.isSample() ? "" : run.id); },
  };
}
