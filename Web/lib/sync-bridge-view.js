// SpireVault Sync, page side: the two offers outside Settings.
//
//   - an "Auto-sync" button in the toolbar, beside Refresh, until sync is set up
//   - one line on the import screen offering the same
//
// Both open Settings at "Your runs" (lib/sync-settings.js), where setup is
// done; until 2026-11-27 they opened a dialog of their own. Everything is
// built with DOM calls and textContent. Paint: lib/sync-bridge.css.

const SVG_NS = "http://www.w3.org/2000/svg";

function el(tag, { className = "", text = "", attrs = {} } = {}, children = []) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  for (const [name, value] of Object.entries(attrs)) node.setAttribute(name, value);
  for (const child of children) if (child) node.append(child);
  return node;
}

/** The two-arrows sync mark, drawn like the toolbar's other icons. */
function syncIcon() {
  const svg = document.createElementNS(SVG_NS, "svg");
  for (const [name, value] of Object.entries({
    width: "14", height: "14", viewBox: "0 0 24 24", fill: "none", stroke: "currentColor",
    "stroke-width": "2", "stroke-linecap": "round", "stroke-linejoin": "round", "aria-hidden": "true",
  })) svg.setAttribute(name, value);
  for (const d of ["M21 12a9 9 0 0 1-15.5 6.2", "M3 12a9 9 0 0 1 15.5-6.2", "M18.5 2v4h-4", "M5.5 22v-4h4"]) {
    const path = document.createElementNS(SVG_NS, "path");
    path.setAttribute("d", d);
    svg.append(path);
  }
  return svg;
}

/** True while the toolbar should offer setup: the extension is missing or cannot read yet. */
export function needsSetup(phase) {
  return ["absent", "needs-switch", "no-folder", "no-account", "paused"].includes(phase);
}

/**
 * @param {{
 *   getState: () => { phase: string },
 *   runCount: () => number,
 *   openSetup: () => void,
 *   onToolbarChange?: () => void,
 * }} options
 *   openSetup: show Settings at "Your runs".
 *   onToolbarChange: the toolbar button appeared, went or changed form after
 *   the page was laid out; the header lays its scene out again (it re-fits on
 *   its own only when its width changes).
 */
export function createView({ getState, runCount, openSetup, onToolbarChange = () => {} }) {
  /**
   * Shows a toolbar's button in the widest form that keeps the toolbar row as
   * tall as it is without it: "Auto-sync" with its icon, then the icon alone,
   * then not at all (Settings and the import screen still offer it).
   * The button arrives after the page has drawn (once the page knows whether
   * the extension is there), so it must never add a line and move the page
   * under the player: at 1024px the label alone pushed the toolbar under the
   * status line and the header grew by 35px.
   * @param {HTMLElement} button
   */
  function fitToolbarButton(button) {
    const row = button.parentElement?.parentElement;
    if (!row) return;
    const rowHeight = () => row.getBoundingClientRect().height;
    button.classList.remove("is-compact");
    button.hidden = true;
    if (row.getBoundingClientRect().width === 0) { button.hidden = false; return; } // a hidden tab: fitted when it shows
    const allowed = rowHeight() + 0.5;
    button.hidden = false;
    if (rowHeight() <= allowed) return;
    button.classList.add("is-compact");
    if (rowHeight() <= allowed) return;
    button.classList.remove("is-compact");
    button.hidden = true;
  }

  /** What the toolbar shows of the button: "none", "icon" or "label". */
  const formOf = (button) => (button.hidden ? "none" : button.classList.contains("is-compact") ? "icon" : "label");

  /** A row's size as the observer last left it, so a refit does not answer its own change. */
  const sizeOf = (row) => { const r = row.getBoundingClientRect(); return `${Math.round(r.width)}x${Math.round(r.height)}`; };

  /**
   * Fits a row's button again whenever the row changes size: its tab shows,
   * the window changes width, or what sits beside it grows (the web font
   * arriving after the fit made the status line wider and pushed the toolbar
   * onto a second line at 1100px).
   */
  const rowSizes = new WeakMap();
  const rowObserver = typeof ResizeObserver === "function"
    ? new ResizeObserver((entries) => {
      if (!needsSetup(getState().phase)) return;
      for (const entry of entries) {
        const row = /** @type {HTMLElement} */ (entry.target);
        if (rowSizes.get(row) === sizeOf(row)) continue;
        const button = row.querySelector('[data-action="sync-setup"]');
        if (!button) continue;
        const before = formOf(button);
        fitToolbarButton(button);
        rowSizes.set(row, sizeOf(row));
        if (formOf(button) !== before) onToolbarChange();
      }
    })
    : null;

  /** One button per toolbar, before Refresh. Shown only while setup is still needed. */
  function renderToolbar() {
    const state = getState();
    const isShown = needsSetup(state.phase);
    let isChanged = false;
    document.querySelectorAll('.app-toolbar-right [data-action="reload-saves"]').forEach((refresh) => {
      let button = refresh.parentElement.querySelector('[data-action="sync-setup"]');
      const before = button ? formOf(button) : "none";
      if (!button) {
        if (!isShown) return;
        button = el("button", {
          className: "btn-ghost btn-icon-text svs-toolbar-btn",
          // The name stays when the label is hidden for room (is-compact).
          attrs: { type: "button", "data-action": "sync-setup", title: "New runs show up by themselves", "aria-label": "Auto-sync" },
        }, [syncIcon(), el("span", { text: "Auto-sync" })]);
        button.addEventListener("click", () => openSetup());
        refresh.before(button);
      }
      // The extension is in but cannot read yet: mark the button so it reads as unfinished.
      button.classList.toggle("is-attention", isShown && state.phase !== "absent");
      if (isShown) fitToolbarButton(button);
      else button.hidden = true;
      if (formOf(button) !== before) isChanged = true;
      const row = button.parentElement?.parentElement;
      if (isShown && row && rowObserver && !rowSizes.has(row)) {
        rowSizes.set(row, sizeOf(row));
        rowObserver.observe(row);
      }
    });
    if (isChanged) onToolbarChange();
  }

  /** On the import screen (no runs yet): one line offering the same card. */
  function renderNudges() {
    const state = getState();
    const isShown = needsSetup(state.phase) && runCount() === 0;
    document.querySelectorAll(".panel-body .empty-state").forEach((root) => {
      let nudge = root.querySelector(".svs-nudge");
      if (!isShown) { nudge?.remove(); return; }
      if (nudge) return;
      const anchor = root.querySelector(".empty-state-actions, .v-empty-hero");
      if (!anchor) return;
      const button = el("button", { className: "svs-btn svs-btn-quiet", text: "Set up auto-sync", attrs: { type: "button" } });
      button.addEventListener("click", () => openSetup());
      nudge = el("div", { className: "svs svs-nudge" }, [
        el("p", { className: "svs-nudge-text" }, [
          el("strong", { text: "Or skip the folder. " }),
          document.createTextNode("SpireVault Sync finds your saves, loads your runs and keeps them up to date after every game."),
        ]),
        button,
      ]);
      anchor.insertAdjacentElement("afterend", nudge);
    });
  }

  function render() {
    renderToolbar();
    renderNudges();
  }

  return { render };
}
