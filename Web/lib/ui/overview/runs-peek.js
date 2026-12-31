// "The runs behind this number": press a bar of "Where climbs end" or a day
// of the Climb calendar, and a small list of those runs opens beside it. Each
// line opens its run (script.js listens for `data-action="open-run"`).
// What a thing stands for is its `data-runs` descriptor (runs-behind.js).
// Styles: styles/src/surfaces/overview-graphs.css.

import { esc } from "../html.js?v=1";
import { plural } from "./numbers.js?v=5";
import { runLine, runsBehind } from "./runs-behind.js?v=5";

/** Runs listed before "and N more". */
const SHOWN = 6;
/** Space kept between the list and what it opened from, and the window's edge. */
const GAP = 8;
/** The page may move this far under an open list before it closes. */
const SCROLL_SLACK = 24;
const ICON_CLOSE = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round"/></svg>';

/**
 * @param {{ title: string, runs: any[] }} found
 * @param {(key: string) => string} climberName
 */
function listHtml(found, climberName) {
  const lines = found.runs.slice(0, SHOWN).map(runLine);
  const more = found.runs.length - lines.length;
  return `
    <div class="v-runs-pop-head">
      <p class="v-runs-pop-title" id="ov-runs-pop-title">${esc(found.title)}</p>
      <button class="v-icon-btn v-runs-pop-close" type="button" data-runs-close aria-label="Close">${ICON_CLOSE}</button>
    </div>
    <p class="v-runs-pop-count">${plural(found.runs.length, "climb")}, newest first</p>
    <ol class="v-runs-pop-list">
      ${lines
        .map((line) => `
      <li>
        <button class="v-runs-pop-run" type="button" data-action="open-run" data-run-id="${esc(line.id)}">
          <span class="v-runs-pop-res is-${line.result}">${line.resultLabel}</span>
          <span class="v-runs-pop-who">${esc([climberName(line.character), line.level].filter(Boolean).join(" "))}</span>
          <span class="v-runs-pop-when">${esc([line.date, line.floor > 0 ? `floor ${line.floor}` : ""].filter(Boolean).join(", "))}</span>
        </button>
      </li>`)
        .join("")}
    </ol>
    ${more > 0 ? `<p class="v-runs-pop-more">and ${more} more in Recent Runs</p>` : ""}`;
}

/** Beside what it opened from: under it when there is room, else over it. @param {HTMLElement} panel @param {Element} anchor */
function place(panel, anchor) {
  if (matchMedia("(max-width: 720px)").matches) {
    panel.classList.add("is-docked");
    panel.style.transform = "";
    return;
  }
  panel.classList.remove("is-docked");
  const at = anchor.getBoundingClientRect();
  const box = panel.getBoundingClientRect();
  const left = Math.min(Math.max(GAP, at.left + at.width / 2 - box.width / 2), window.innerWidth - box.width - GAP);
  const under = at.bottom + GAP;
  const top = under + box.height <= window.innerHeight - GAP ? under : Math.max(GAP, at.top - box.height - GAP);
  panel.style.transform = `translate(${Math.round(left)}px, ${Math.round(top)}px)`;
}

/**
 * Moves the keyboard to the next (or previous) calendar day that has climbs.
 * One day at a time is in the Tab order; this hands that place on.
 * @param {HTMLElement} from @param {1|-1} direction
 */
function stepDay(from, direction) {
  const days = [...(from.closest(".v-cal-grid")?.querySelectorAll(".v-cal-day[data-runs]") ?? [])];
  const next = days[days.indexOf(from) + direction];
  if (!(next instanceof HTMLElement)) return;
  from.setAttribute("tabindex", "-1");
  next.setAttribute("tabindex", "0");
  next.focus();
}

/**
 * @param {{
 *   area: HTMLElement,                                              where the things that carry `data-runs` are
 *   host: HTMLElement,                                              what the list is added to
 *   context: () => import("./registry.js").OverviewContext,
 *   isOff: () => boolean,                                           true while nothing should open (Arrange mode)
 * }} options
 * @returns {{ hide: () => void }}
 */
export function initRunsPeek({ area, host, context, isOff }) {
  /** @type {Element|null} */
  let anchor = null;
  let anchorTop = 0;
  const panel = document.createElement("div");
  panel.className = "v-runs-pop";
  panel.id = "ov-runs-pop";
  panel.hidden = true;
  panel.setAttribute("role", "dialog");
  panel.setAttribute("aria-labelledby", "ov-runs-pop-title");
  host.append(panel);

  /** @param {boolean} [refocus] put the keyboard back where it came from */
  const hide = (refocus = false) => {
    if (!anchor) return;
    const from = anchor;
    anchor = null;
    panel.hidden = true;
    from.removeAttribute("aria-expanded");
    if (refocus && from.isConnected && /** @type {any} */ (from).focus) /** @type {any} */ (from).focus({ preventScroll: true });
  };

  /** @param {Element} el @param {boolean} byKeyboard */
  const open = (el, byKeyboard) => {
    const ctx = context();
    const found = runsBehind(el.getAttribute("data-runs"), ctx.runs);
    if (!found || found.runs.length === 0) return;
    hide();
    panel.innerHTML = listHtml(found, ctx.h.characterName);
    panel.hidden = false;
    place(panel, el);
    anchor = el;
    anchorTop = el.getBoundingClientRect().top;
    el.setAttribute("aria-expanded", "true");
    const first = byKeyboard ? panel.querySelector(".v-runs-pop-run") : null;
    if (first instanceof HTMLElement) first.focus({ preventScroll: true });
  };

  const target = (/** @type {Event} */ e) => (e.target instanceof Element ? e.target.closest("[data-runs]") : null);

  area.addEventListener("click", (e) => {
    const el = target(e);
    if (!el || isOff()) return;
    if (el === anchor) hide();
    else open(el, e.detail === 0);
  });
  // A bar is not a button: Enter and Space press it. On the calendar the
  // arrow keys step through the days that have climbs.
  area.addEventListener("keydown", (e) => {
    if (e.target instanceof HTMLElement && e.target.matches(".v-cal-day[data-runs]") && e.key.startsWith("Arrow")) {
      e.preventDefault();
      stepDay(e.target, e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : 1);
      return;
    }
    if ((e.key !== "Enter" && e.key !== " ") || !(e.target instanceof Element) || !e.target.matches("[data-runs]") || isOff()) return;
    e.preventDefault();
    if (e.target === anchor) hide(true);
    else open(e.target, true);
  });
  document.addEventListener("click", (e) => {
    if (!anchor || !(e.target instanceof Element)) return;
    if (panel.contains(e.target)) {
      // Opening a run, or the close button, puts the list away.
      if (e.target.closest('[data-action="open-run"]')) hide();
      else if (e.target.closest("[data-runs-close]")) hide(true);
      return;
    }
    if (!e.target.closest("[data-runs]")) hide();
  });
  document.addEventListener("keydown", (e) => {
    if (e.key !== "Escape" || !anchor) return;
    e.stopImmediatePropagation();
    hide(true);
  }, true);
  document.addEventListener("scroll", () => {
    if (anchor && (!anchor.isConnected || Math.abs(anchor.getBoundingClientRect().top - anchorTop) > SCROLL_SLACK)) hide();
  }, { passive: true, capture: true });
  window.addEventListener("resize", () => hide());
  // The keyboard walking out of the list closes it, as a click outside does.
  panel.addEventListener("focusout", (e) => {
    const next = e.relatedTarget instanceof Node ? e.relatedTarget : null;
    if (next && !panel.contains(next) && next !== anchor) hide();
  });
  // The board can be drawn again under an open list: then it has nothing to stand beside.
  document.addEventListener("pointermove", () => { if (anchor && !anchor.isConnected) hide(); }, { passive: true });

  return { hide };
}
