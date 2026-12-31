// run-page.js
// =========================================================================
// What moves on the run page: the panel over a card or a relic (card-peek.js),
// the floor picked on the path (run-walk.js), the order/piles switch, and the older and newer arrows. The
// words and markup come from run-page-model.js and run-page-view.js; the rest
// of the page is drawn by script.js.
// =========================================================================

import { createPeek } from "./card-peek.js?v=23";
import { floorHtml } from "./run-floor.js?v=11";
import { floorOf, pageEntry } from "./run-page-model.js?v=24";
import { deckListHtml, navHtml } from "./run-page-view.js?v=27";
import { createWalk } from "./run-walk.js?v=8";

const DECK_VIEW_KEY = "vault.web.runpage.deck.v1";

/** @returns {"order"|"piles"} */
export function savedDeckView() {
  try { return localStorage.getItem(DECK_VIEW_KEY) === "piles" ? "piles" : "order"; } catch { return "order"; }
}

/** @param {"order"|"piles"} view */
function saveDeckView(view) {
  try { localStorage.setItem(DECK_VIEW_KEY, view); } catch { /* private mode: kept for this page only */ }
}

/**
 * @param {{ modal: HTMLElement, body: HTMLElement, nav: HTMLElement|null, onStep: (direction: "older"|"newer") => void }} options
 */
export function createRunPage({ modal, body, nav, onStep }) {
  /** @type {import("./run-page-model.js?v=24").RunPage|null} */
  let page = null;
  const peek = createPeek({ area: body, host: modal, id: "rp-peek", entryFor: (key) => (page ? pageEntry(page, key) : null) });
  createWalk({
    area: body,
    onDraw: peek.hide,
    drawFloor: (floor) => {
      const entry = page && floorOf(page, floor);
      return entry ? floorHtml(entry) : "";
    },
  });

  body.addEventListener("click", (e) => {
    const view = e.target instanceof Element ? e.target.closest("[data-rp-view]")?.getAttribute("data-rp-view") : null;
    if (view === "order" || view === "piles") setDeckView(view);
  });
  nav?.addEventListener("click", (e) => {
    const step = e.target instanceof Element ? e.target.closest("[data-rp-step]")?.getAttribute("data-rp-step") : null;
    if (step === "older" || step === "newer") onStep(step);
  });

  function setDeckView(/** @type {"order"|"piles"} */ view) {
    const slot = body.querySelector("[data-rp-deck-slot]");
    if (!page || !slot) return;
    saveDeckView(view);
    slot.innerHTML = deckListHtml(page, view);
    body.querySelectorAll("[data-rp-view]").forEach((b) => b.setAttribute("aria-pressed", String(b.getAttribute("data-rp-view") === view)));
  }

  document.addEventListener("keydown", (e) => {
    if (modal.hidden) return;
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
    if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
    if (e.target instanceof Element && e.target.closest("input, textarea, select")) return;
    if (!nav?.querySelector(`[data-rp-step="${e.key === "ArrowLeft" ? "newer" : "older"}"]:not([disabled])`)) return;
    e.preventDefault();
    onStep(e.key === "ArrowLeft" ? "newer" : "older");
  }, true);

  return {
    /** After the page's HTML is in place. */
    show(/** @type {import("./run-page-model.js?v=24").RunPage|null} */ next, /** @type {{ index: number, total: number }} */ where) {
      peek.hide();
      page = next;
      if (!nav) return;
      // The arrow that was pressed is drawn again: keep the keyboard on it,
      // or on the other one at the end of the list.
      const step = nav.contains(document.activeElement) ? document.activeElement?.getAttribute("data-rp-step") : null;
      nav.innerHTML = navHtml(where);
      const again = step && (nav.querySelector(`[data-rp-step="${step}"]:not([disabled])`) ?? nav.querySelector("[data-rp-step]:not([disabled])"));
      if (again instanceof HTMLElement) again.focus({ preventScroll: true });
    },
    hide: peek.hide,
  };
}
