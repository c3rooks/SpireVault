// The gallery sheet opened from Arrange mode (edit.js). A side sheet on wide
// screens, a bottom sheet on phones. Two tabs:
//   Widgets    every tile shows a live preview drawn from the player's own
//              climbs, one line on what it tells them, and either Add or
//              "On your Overview" for a widget that cannot repeat
//   Templates  ready-made boards (templates.js), each with a small picture
//              of its layout; using one replaces the board (Undo in edit.js)

import { esc } from "../html.js?v=1";
import { IS_FIRST_GAME } from "../../game.js?v=27";
import { sameArrangement } from "./layout.js?v=5";
import { CATALOG, WIDGETS, cellHtml } from "./registry.js?v=36";
import { miniature, templateLayout, usableTemplates } from "./templates.js?v=7";

const CATEGORY_NAMES = Object.freeze({
  progress: "Progress",
  characters: "Characters",
  enemies: "Enemies",
  "cards-relics": "Cards & relics",
  paths: "Paths",
  coop: "Co-op",
  community: "Community",
  layout: "Layout",
});
/** Width each size is drawn at before the preview scales it down. */
const PREVIEW_WIDTH = Object.freeze({ S: 300, M: 420, L: 620, W: 1100 });
/** Space kept around a preview inside its frame. */
const PREVIEW_INSET = 10;
const ICON_CLOSE = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round"/></svg>';
const ICON_SEARCH = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="6.5" fill="none" stroke="currentColor" stroke-width="2.4"/><path d="m16 16 4.5 4.5" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/></svg>';

/**
 * @param {import("./registry.js").Widget} widget
 * @param {import("./layout.js").Layout} layout
 * @param {import("./registry.js").OverviewContext} ctx
 */
function tileHtml(widget, layout, ctx) {
  const placed = layout.items.some((item) => item.id === widget.id);
  const blocked = placed && !widget.repeatable;
  const item = { key: `preview-${widget.id}`, id: widget.id, size: widget.defaultSize, settings: defaults(widget) };
  const drawn = cellHtml(item, ctx, 0);
  const empty = widget.emptyText || `Needs ${(widget.needs || "more climbs").toLowerCase()} to show anything.`;
  const action = blocked
    ? '<span class="v-gal-placed">On your Overview <span aria-hidden="true">✓</span></span>'
    : `<button class="v-btn v-btn--primary v-gal-add" type="button" data-gal-add="${esc(widget.id)}" aria-label="Add ${esc(widget.title)}">${placed ? "Add another" : "Add"}</button>`;
  return `
    <li class="v-gal-tile${blocked ? " is-placed" : ""}" data-category="${esc(widget.category)}" data-search="${esc(`${widget.title} ${widget.blurb}`.toLowerCase())}">
      <div class="v-gal-preview${widget.category === "layout" ? " is-short" : ""}" aria-hidden="true" inert>${drawn
        ? `<div class="v-gal-stage" data-size="${esc(widget.defaultSize)}" style="--pw:${widget.previewWidth || PREVIEW_WIDTH[widget.defaultSize] || 620}px">${drawn}</div>`
        : `<p class="v-gal-empty">${esc(empty)}</p>`}
      </div>
      <div class="v-gal-text">
        <h3>${esc(widget.title)}</h3>
        <p>${esc(widget.blurb)}</p>
      </div>
      <div class="v-gal-act">${action}</div>
    </li>`;
}

/** A name longer than this does not fit a small block: the widget's own title stands in. */
const MINI_NAME_MAX = 14;

/**
 * What a block in the small picture says: the choice that names the widget
 * ("Win rate" for a stat tile) when it is short, else the widget's title.
 * @param {import("./layout.js").LayoutItem} item
 */
function miniName(item) {
  const widget = WIDGETS[item.id];
  const options = widget.nameSetting && widget.settingLabels && widget.settingLabels[widget.nameSetting] && widget.settingLabels[widget.nameSetting].options;
  const chosen = options && options[item.settings[widget.nameSetting]];
  return chosen && chosen.length <= MINI_NAME_MAX ? chosen : widget.title;
}

/** A template's board in small: one block per widget, as wide as its share of the row. @param {import("./layout.js").Layout} board */
function miniatureHtml(board) {
  // The rows hold the board's widgets in order: walk both together.
  let at = 0;
  return miniature(board, CATALOG)
    .map((row) => `<div class="v-tpl-row">${row
      .map((cell) => {
        const item = board.items[at];
        at += 1;
        return `<span class="v-tpl-cell${cell.id === "heading" ? " is-rule" : ""}" style="--span:${cell.span}"><i>${esc(miniName(item))}</i></span>`;
      })
      .join("")}</div>`)
    .join("");
}

/**
 * @param {import("./templates.js").Template} template
 * @param {import("./layout.js").Layout} layout  the board as it is now
 */
function templateHtml(template, layout) {
  const board = templateLayout(template, CATALOG, 0);
  const action = sameArrangement(board, layout)
    ? '<span class="v-gal-placed">Your board now <span aria-hidden="true">✓</span></span>'
    : `<button class="v-btn v-btn--primary v-gal-add" type="button" data-gal-template="${esc(template.id)}" aria-label="Use the ${esc(template.name)} board">Use this board</button>`;
  return `
    <li class="v-gal-tile v-tpl">
      <div class="v-tpl-mini" aria-hidden="true">${miniatureHtml(board)}</div>
      <div class="v-gal-text">
        <h3>${esc(template.name)}</h3>
        <p>${esc(template.blurb)}</p>
      </div>
      <div class="v-gal-act"><span class="v-tpl-count">${board.items.length} widgets</span>${action}</div>
    </li>`;
}

const TABS = Object.freeze({ widgets: "Widgets", templates: "Templates" });

/** @param {string} current */
function tabsHtml(current) {
  return `
      <div class="v-gal-tabs" role="tablist" aria-label="What to add">
        ${Object.entries(TABS)
          .map(([key, label]) => `<button class="v-gal-tab" type="button" role="tab" id="v-gal-tab-${key}" aria-controls="v-gal-panel-${key}" aria-selected="${key === current}" tabindex="${key === current ? 0 : -1}" data-gal-tab="${key}">${label}</button>`)
          .join("")}
      </div>`;
}

/** @param {import("./registry.js").Widget} widget */
function defaults(widget) {
  return Object.fromEntries(Object.entries(widget.settings || {}).map(([name, spec]) => [name, spec.default]));
}

/** Fits each preview's stage to its frame. @param {HTMLElement} sheet */
function fitPreviews(sheet) {
  sheet.querySelectorAll(".v-gal-preview").forEach((frame) => {
    const stage = /** @type {HTMLElement|null} */ (frame.querySelector(".v-gal-stage"));
    if (!stage) return;
    const natural = Number.parseFloat(stage.style.getPropertyValue("--pw")) || 620;
    // Whole widget in view: fit the frame's width and height, then center it.
    const room = frame.clientHeight - PREVIEW_INSET * 2;
    const scale = Math.min(1, (frame.clientWidth - PREVIEW_INSET * 2) / natural, room / Math.max(1, stage.offsetHeight));
    stage.style.setProperty("--scale", scale.toFixed(4));
    stage.style.setProperty("--top", `${Math.round((frame.clientHeight - stage.offsetHeight * scale) / 2)}px`);
  });
}

/**
 * @param {{
 *   layout: import("./layout.js").Layout,
 *   ctx: import("./registry.js").OverviewContext,
 *   onAdd: (id: string) => boolean,
 *   onTemplate?: (template: import("./templates.js").Template) => boolean,
 *   tab?: "widgets"|"templates",
 * }} options
 */
export function openGallery(options) {
  const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  // New to this Overview first, then another copy of a placed one, layout
  // tools after those, and widgets already placed (that cannot repeat) last.
  const placed = (w) => options.layout.items.some((item) => item.id === w.id);
  const rank = (w) => (placed(w) && !w.repeatable ? 3 : w.category === "layout" ? 2 : placed(w) ? 1 : 0);
  const widgets = Object.values(WIDGETS)
    .map((w, index) => ({ w, index }))
    .sort((a, b) => rank(a.w) - rank(b.w) || a.index - b.index)
    .map(({ w }) => w);
  const categories = Object.keys(CATEGORY_NAMES).filter((key) => widgets.some((w) => w.category === key));
  const templates = options.onTemplate ? usableTemplates(CATALOG, IS_FIRST_GAME) : [];
  const startTab = options.tab === "templates" && templates.length > 0 ? "templates" : "widgets";
  const dialog = document.createElement("dialog");
  dialog.className = "v-gal";
  dialog.setAttribute("aria-labelledby", "v-gal-title");
  dialog.innerHTML = `
    <div class="v-gal-sheet">
      <header class="v-gal-head">
        <h2 id="v-gal-title">Add to your Overview</h2>
        <button class="v-icon-btn v-gal-close" type="button" data-gal-close aria-label="Close">${ICON_CLOSE}</button>
      </header>
      ${templates.length > 0 ? tabsHtml(startTab) : ""}
      <div class="v-gal-panel" id="v-gal-panel-widgets"${templates.length > 0 ? ' role="tabpanel" aria-labelledby="v-gal-tab-widgets"' : ""}${startTab === "widgets" ? "" : " hidden"}>
        <label class="v-gal-search">${ICON_SEARCH}<span class="v-sr">Search widgets</span><input type="search" placeholder="Search widgets" autocomplete="off" data-gal-search></label>
        <div class="v-gal-cats" role="group" aria-label="Category">
          <button class="v-runs-chip" type="button" aria-pressed="true" data-gal-cat="">All</button>
          ${categories.map((key) => `<button class="v-runs-chip" type="button" aria-pressed="false" data-gal-cat="${esc(key)}">${esc(CATEGORY_NAMES[key])}</button>`).join("")}
        </div>
        <p class="v-gal-note">Previews use your own climbs.</p>
        <ul class="v-gal-list">${widgets.map((w) => tileHtml(w, options.layout, options.ctx)).join("")}</ul>
        <p class="v-gal-none" hidden>No widget matches that.</p>
      </div>
      <div class="v-gal-panel" id="v-gal-panel-templates" role="tabpanel" aria-labelledby="v-gal-tab-templates"${startTab === "templates" ? "" : " hidden"}>
        <p class="v-gal-note">A template replaces the board you have now. Undo puts yours back, and you can change anything after.</p>
        <ul class="v-gal-list">${templates.map((template) => templateHtml(template, options.layout)).join("")}</ul>
      </div>
    </div>`;
  document.body.appendChild(dialog);

  let category = "";
  const filter = () => {
    const query = /** @type {HTMLInputElement} */ (dialog.querySelector("[data-gal-search]")).value.trim().toLowerCase();
    let shown = 0;
    // Widgets only: the templates on the other tab have no category to match.
    dialog.querySelectorAll("#v-gal-panel-widgets .v-gal-tile").forEach((tile) => {
      const el = /** @type {HTMLElement} */ (tile);
      const match = (!category || el.dataset.category === category) && (!query || (el.dataset.search || "").includes(query));
      el.hidden = !match;
      if (match) shown += 1;
    });
    /** @type {HTMLElement} */ (dialog.querySelector(".v-gal-none")).hidden = shown > 0;
    fitPreviews(dialog);
  };
  const close = () => {
    if (dialog.open) dialog.close();
  };
  /** @param {string} name "widgets" or "templates" */
  const showTab = (name) => {
    dialog.querySelectorAll("[data-gal-tab]").forEach((button) => {
      const isOn = button.getAttribute("data-gal-tab") === name;
      button.setAttribute("aria-selected", String(isOn));
      button.setAttribute("tabindex", isOn ? "0" : "-1");
    });
    dialog.querySelectorAll(".v-gal-panel").forEach((panel) => {
      /** @type {HTMLElement} */ (panel).hidden = panel.id !== `v-gal-panel-${name}`;
    });
    fitPreviews(dialog);
  };
  const onResize = () => fitPreviews(dialog);

  dialog.addEventListener("click", (event) => {
    const target = event.target instanceof Element ? event.target : null;
    if (!target) return;
    if (target === dialog || target.closest("[data-gal-close]")) {
      close();
      return;
    }
    const cat = target.closest("[data-gal-cat]");
    if (cat) {
      category = cat.getAttribute("data-gal-cat") || "";
      dialog.querySelectorAll("[data-gal-cat]").forEach((chip) => chip.setAttribute("aria-pressed", String(chip === cat)));
      filter();
      return;
    }
    const tab = target.closest("[data-gal-tab]");
    if (tab) {
      showTab(tab.getAttribute("data-gal-tab") || "widgets");
      return;
    }
    const use = target.closest("[data-gal-template]");
    if (use) {
      const template = templates.find((t) => t.id === use.getAttribute("data-gal-template"));
      // The sheet closes first: while it is open the board behind it can take
      // neither the keyboard nor an announcement.
      if (template && options.onTemplate) {
        close();
        options.onTemplate(template);
      }
      return;
    }
    const add = target.closest("[data-gal-add]");
    if (add && options.onAdd(add.getAttribute("data-gal-add") || "")) close();
  });
  // Left and right move between the two tabs, as a tab list should.
  dialog.addEventListener("keydown", (event) => {
    const tab = event.target instanceof Element ? event.target.closest("[data-gal-tab]") : null;
    if (!tab || (event.key !== "ArrowLeft" && event.key !== "ArrowRight")) return;
    event.preventDefault();
    const next = tab.getAttribute("data-gal-tab") === "widgets" ? "templates" : "widgets";
    showTab(next);
    const button = dialog.querySelector(`[data-gal-tab="${next}"]`);
    if (button instanceof HTMLElement) button.focus();
  });
  dialog.addEventListener("input", filter);
  dialog.addEventListener("close", () => {
    window.removeEventListener("resize", onResize);
    dialog.remove();
    if (opener && opener.isConnected) opener.focus({ preventScroll: true });
  });
  window.addEventListener("resize", onResize);
  dialog.showModal();
  fitPreviews(dialog);
  return dialog;
}
