// card-peek.js
// =========================================================================
// The panel that opens over a card, a relic or a floor: on hover, on keyboard
// focus, or on a tap (a second tap closes it). Over a card, pointing only adds
// what the card does not say; a press or a tap shows the card large, and the
// next one puts it away. Anything with `data-peek` in the area has a panel. Used by the run page and the Overview's widgets; what it
// says comes from run-page-view.js peekHtml, how it looks from run-page.css.
// =========================================================================

import { peekHtml } from "./run-page-view.js?v=29";

const HOVER_DELAY_MS = 70;
const GAP = 12;
const EDGE = 10;
const SCROLL_SLACK = 6;

/**
 * Beside the anchor where there is room, never off the screen. In a strip the
 * panel would cover the next cards, so there it goes over (or under) them.
 * @param {HTMLElement} panel @param {Element} anchor @param {boolean} isStrip
 */
function place(panel, anchor, isStrip) {
  const a = anchor.getBoundingClientRect();
  const { offsetWidth: w, offsetHeight: h } = panel;
  const [over, under] = [a.top - GAP - h, a.bottom + GAP];
  const strip = over >= EDGE ? over : under + h + EDGE <= innerHeight ? under : null;
  if (isStrip && strip !== null) {
    const middle = Math.max(EDGE, Math.min(innerWidth - w - EDGE, a.left + a.width / 2 - w / 2));
    panel.style.transform = `translate(${Math.round(middle)}px, ${Math.round(strip)}px)`;
    return;
  }
  const right = a.right + GAP;
  const left = right + w + EDGE <= innerWidth ? right : a.left - GAP - w >= EDGE ? a.left - GAP - w : Math.max(EDGE, Math.min(innerWidth - w - EDGE, a.left + a.width / 2 - w / 2));
  const top = Math.max(EDGE, Math.min(innerHeight - h - EDGE, a.top + a.height / 2 - h / 2));
  panel.style.transform = `translate(${Math.round(left)}px, ${Math.round(top)}px)`;
}

/**
 * @param {{ area: HTMLElement, host: HTMLElement, id: string, entryFor: (key: string) => any, isStrip?: boolean }} options
 *   area: where the things to peek at are; host: what the panel is added to;
 *   entryFor: what to show for a `data-peek` value, nothing for no panel
 * @returns {{ hide: () => void }}
 */
export function createPeek({ area, host, id, entryFor, isStrip = false }) {
  let timer = 0;
  /** @type {HTMLElement|null} */
  let anchor = null;
  /** Where the anchor stood when the panel opened. */
  let anchorTop = 0;
  /** What the next press closes: what was open when it began, but not a mouse's panel without the card in it. */
  let pressedOn = null;
  let isPressed = false;
  const panel = document.createElement("div");
  panel.className = "rp-peek";
  panel.id = id;
  panel.hidden = true;
  panel.setAttribute("role", "tooltip");
  host.append(panel);

  const hide = () => {
    clearTimeout(timer);
    panel.hidden = true;
    anchor?.removeAttribute("aria-describedby");
    anchor?.classList.remove("is-peeking");
    anchor = null;
  };
  const isDocked = () => matchMedia("(max-width: 720px)").matches;
  const show = (/** @type {HTMLElement} */ el, isPress = false) => {
    const entry = el.isConnected ? entryFor(el.dataset.peek ?? "") : null;
    if (!entry) return;
    if (anchor !== el) hide();
    const html = peekHtml(entry, { isCardShown: !isPress && el.querySelector(".rp-card-face") !== null });
    if (!html) return;
    anchor = el;
    isPressed = isPress;
    anchorTop = el.getBoundingClientRect().top;
    panel.innerHTML = html;
    panel.hidden = false;
    panel.classList.toggle("is-docked", isDocked());
    if (isDocked()) panel.style.transform = "";
    else place(panel, el, isStrip);
    el.setAttribute("aria-describedby", panel.id);
    el.classList.add("is-peeking");
  };
  const target = (/** @type {Event} */ e) => (e.target instanceof Element ? /** @type {HTMLElement|null} */ (e.target.closest("[data-peek]")) : null);

  area.addEventListener("pointerover", (e) => {
    const el = target(e);
    if (e.pointerType !== "mouse" || !el || el === anchor) return;
    clearTimeout(timer);
    timer = window.setTimeout(() => show(el), anchor ? 0 : HOVER_DELAY_MS);
  });
  area.addEventListener("pointerout", (e) => {
    const el = target(e);
    if (e.pointerType !== "mouse" || !el || (e.relatedTarget instanceof Node && el.contains(e.relatedTarget))) return;
    hide();
  });
  area.addEventListener("focusin", (e) => {
    const el = target(e);
    if (el?.matches(":focus-visible")) show(el);
  });
  area.addEventListener("focusout", (e) => { if (target(e) === anchor) hide(); });
  // Reading on puts the panel away; the nudge a tap can give the page does not.
  document.addEventListener("scroll", () => {
    if (anchor && Math.abs(anchor.getBoundingClientRect().top - anchorTop) > SCROLL_SLACK) hide();
  }, { passive: true, capture: true });
  // The page can draw the thing under the pointer again, and then it never says the pointer left.
  document.addEventListener("pointermove", () => { if (anchor && !anchor.isConnected) hide(); }, { passive: true });
  document.addEventListener("pointerdown", (e) => { pressedOn = isPressed || e.pointerType !== "mouse" ? anchor : null; }, { capture: true });
  document.addEventListener("click", (e) => {
    const el = target(e);
    if (!el || !area.contains(el)) {
      if (anchor) hide();
      return;
    }
    // A second tap closes it. A press can focus the button first, which
    // opens the panel, so what counts is what was open before the press.
    if (e.detail > 0 && pressedOn === el) hide();
    else show(el, true);
  });
  // Pressing the panel must not take focus from the card: that would hide it
  // mid-press, and the tap would land on what is behind it.
  panel.addEventListener("mousedown", (e) => e.preventDefault());
  document.addEventListener("keydown", (e) => {
    if (e.key !== "Escape" || panel.hidden) return;
    // The panel goes first; what it opened over stays.
    e.stopImmediatePropagation();
    hide();
  }, true);

  return { hide };
}
