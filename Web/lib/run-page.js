// run-page.js
// =========================================================================
// What moves on the run page: the panel over a card or a relic (card-peek.js),
// the floor picked on the path (run-walk.js), the switch over the deck, how large
// its cards are (run-page-fit.js), and the older and newer arrows. The words and
// markup come from run-page-model.js and run-page-view.js; the rest of the page
// is drawn by script.js.
// =========================================================================

import { createPeek } from "./card-peek.js?v=28";
import { floorHtml } from "./run-floor.js?v=16";
import { deckFit, lostFit } from "./run-page-fit.js?v=5";
import { floorOf, pageEntry } from "./run-page-model.js?v=30";
import { deckHead, deckListHtml, navHtml } from "./run-page-view.js?v=33";
import { createWalk } from "./run-walk.js?v=8";

const DECK_VIEW_KEY = "vault.web.runpage.deck.v1";
/** From here up a whole run fits in the window; below, the page scrolls. With run-page.css. */
const WIDE = "(min-width: 1000px)";

/** @typedef {import("./run-page-view.js?v=33").DeckView} DeckView */

/** How the player likes the deck. Never "lost": the next run opens on its deck. @returns {"order"|"piles"} */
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
  /** @type {import("./run-page-model.js?v=30").RunPage|null} */
  let page = null;
  /** How tall the deck was last drawn. */
  let deckHeight = 0;
  const peek = createPeek({ area: body, host: modal, id: "rp-peek", entryFor: (key) => (page ? pageEntry(page, key) : null) });
  createWalk({
    area: body,
    onDraw: peek.hide,
    drawFloor: (floor) => {
      const entry = page && floorOf(page, floor);
      return entry ? floorHtml(entry) : "";
    },
  });

  /** Later changes to the page: the window, the link strip, a font. Drawn on the next frame, so a change of size never answers itself. */
  let frame = 0;
  const refit = () => {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(fit);
  };
  const resized = new ResizeObserver(refit);
  window.addEventListener("resize", refit);
  // Text measured before its font was in can take another line with it.
  document.fonts?.addEventListener("loadingdone", refit);

  body.addEventListener("click", (e) => {
    const view = e.target instanceof Element ? e.target.closest("[data-rp-view]")?.getAttribute("data-rp-view") : null;
    if (view === "order" || view === "piles" || view === "lost") setDeckView(view);
  });
  nav?.addEventListener("click", (e) => {
    const step = e.target instanceof Element ? e.target.closest("[data-rp-step]")?.getAttribute("data-rp-step") : null;
    if (step === "older" || step === "newer") onStep(step);
  });

  /** The height the page can give the deck with nothing left to scroll to. @param {HTMLElement} slot */
  function roomFor(slot) {
    const box = /** @type {HTMLElement} */ (body.parentElement);
    const most = parseFloat(getComputedStyle(box).maxHeight) || window.innerHeight;
    const content = [...body.children].reduce((sum, el) => sum + /** @type {HTMLElement} */ (el).offsetHeight, 0);
    return most - (box.offsetHeight - body.offsetHeight) - (content - slot.offsetHeight);
  }

  /** Draws the deck, or what it lost, as large as the window lets it. */
  function fit() {
    const slot = body.querySelector("[data-rp-deck-slot]");
    const list = slot?.firstElementChild;
    if (!(slot instanceof HTMLElement) || !(list instanceof HTMLElement) || modal.hidden) return;
    const isLost = list.classList.contains("rp-lost");
    const isWide = window.matchMedia(WIDE).matches;
    const place = { count: list.children.length, width: list.clientWidth, room: isWide ? roomFor(slot) : 0 };
    const lost = isWide && isLost ? lostFit(place) : null;
    const columns = lost?.columns ?? (isWide ? deckFit(place) : null);
    list.classList.toggle("is-fitted", columns !== null);
    list.style.setProperty("--rp-columns", String(columns ?? ""));
    list.style.setProperty("--rp-lost-card", lost ? `${lost.card}px` : "");
    // The lost cards stand where the deck stood, so the page does not shrink under the pointer.
    slot.style.minHeight = lost ? `${Math.min(deckHeight, place.room)}px` : "";
    if (!isLost) deckHeight = slot.offsetHeight;
  }

  function setDeckView(/** @type {DeckView} */ view) {
    const slot = body.querySelector("[data-rp-deck-slot]");
    if (!page || !slot) return;
    peek.hide();
    if (view !== "lost") saveDeckView(view);
    slot.innerHTML = deckListHtml(page, view);
    const head = deckHead(page, view);
    body.querySelectorAll("[data-rp-deck-title]").forEach((el) => { el.textContent = head.title; });
    body.querySelectorAll("[data-rp-deck-count]").forEach((el) => { el.textContent = head.count; });
    fit();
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
    /** After the page's HTML is in place and on the screen. */
    show(/** @type {import("./run-page-model.js?v=30").RunPage|null} */ next, /** @type {{ index: number, total: number }} */ where) {
      peek.hide();
      page = next;
      fit();
      resized.disconnect();
      for (const el of [body, body.querySelector(".rb"), body.querySelector("[data-run-share]")]) if (el) resized.observe(el);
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
