// The Overview's "Last run" widget (new look): the newest run at a glance,
// arrows that count on from it (2, 3, 4: each one older), and a climber to follow. Which run
// is showing is a place, not a preference, so it lives for the visit only; the
// climber, and whether the whole run is open, are remembered on this device,
// apart from the layout, so neither counts as arranging the Overview.
// Styles: styles/src/surfaces/overview-last-run.css.

import { gameKey } from "../../game.js?v=27";
import { beltHtml, relicsHtml, vitalsHtml, walkHtml } from "../../run-board.js?v=11";
import { floorHtml } from "../../run-floor.js?v=8";
import { floorOf, pageEntry } from "../../run-page-model.js?v=24";
import { cardFace, deckListHtml } from "../../run-page-view.js?v=24";
import { esc } from "../html.js?v=1";

const CLIMBER_KEY = gameKey("vault.web.overview.lastrun.v1");
const OPEN_KEY = "vault.web.overview.lastrun.open.v1";
const ANYONE = "all";
/** What the keys of this widget's panels start with (card-peek.js). */
const PEEK = "lr-";

/** @typedef {{ climber: string, runId: string|null, isOpen?: boolean, hasAllRelics?: boolean }} LastRunView  isOpen: path and cards; hasAllRelics: on a narrow widget */

/** @param {string} key @returns {string|null} */
function saved(key) {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

/** @param {string} key @param {string} value */
function save(key, value) {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    /* storage blocked: it lasts for this visit */
  }
}

/** @type {LastRunView|null} */
let view = null;
const currentView = () => (view ??= Object.freeze({ climber: saved(CLIMBER_KEY) || ANYONE, runId: null, isOpen: saved(OPEN_KEY) === "yes" }));

/** @param {any} run */
const climberOf = (run) => String(run.character || "").toLowerCase();

/**
 * @param {ReadonlyArray<any>} byDateDesc @param {LastRunView} at
 * @returns {{ climber: string, pool: ReadonlyArray<any>, index: number }}  index -1 with no runs
 */
export function placeOf(byDateDesc, at) {
  const own = byDateDesc.filter((run) => climberOf(run) === at.climber);
  // A climber whose runs are gone (another account, cleared data) shows everyone.
  const climber = own.length > 0 ? at.climber : ANYONE;
  const pool = climber === ANYONE ? byDateDesc : own;
  const found = at.runId === null ? 0 : pool.findIndex((run) => String(run.id) === at.runId);
  return { climber, pool, index: pool.length === 0 ? -1 : Math.max(0, found) };
}

/**
 * @param {ReadonlyArray<any>} byDateDesc @param {LastRunView} at @param {"older"|"newer"} direction
 * @returns {LastRunView}
 */
export function stepped(byDateDesc, at, direction) {
  const { climber, pool, index } = placeOf(byDateDesc, at);
  const next = pool[index + (direction === "older" ? 1 : -1)];
  // Back at the newest: follow the newest again as runs come in.
  if (!next) return { ...at, climber };
  return { ...at, climber, runId: next === pool[0] ? null : String(next.id) };
}

/**
 * A press on the widget's arrows, climbers or "Show path and cards". The caller draws it again.
 * @param {Element} target @param {ReadonlyArray<any>} byDateDesc
 * @returns {string[]|null}  what to focus after redrawing, first choice first; null when it was not for this widget
 */
export function handleLastRunPress(target, byDateDesc) {
  const step = target.closest("[data-lr-step]")?.getAttribute("data-lr-step");
  if (step === "older" || step === "newer") {
    view = Object.freeze(stepped(byDateDesc, currentView(), step));
    return [`[data-lr-step="${step}"]:not([disabled])`, "[data-lr-step]:not([disabled])"];
  }
  if (target.closest("[data-lr-open]")) {
    const isOpen = !currentView().isOpen;
    view = Object.freeze({ ...currentView(), isOpen });
    save(OPEN_KEY, isOpen ? "yes" : "no");
    return ["[data-lr-open]"];
  }
  if (target.closest("[data-lr-relics]")) {
    view = Object.freeze({ ...currentView(), hasAllRelics: true });
    return [".v-lr-relics li:nth-child(8) button"];
  }
  const climber = target.closest("[data-lr-climber]")?.getAttribute("data-lr-climber");
  if (!climber) return null;
  view = Object.freeze({ ...currentView(), climber, runId: null });
  save(CLIMBER_KEY, climber);
  return ['[data-lr-climber][aria-pressed="true"]'];
}

/** The run on show, for the panels over its cards and relics and the floor picked on its path. */
let glance = null;

/** @param {number} floor of the run on show @returns {string} its panel, for the path in the widget (run-walk.js) */
export function lastRunFloor(floor) {
  const entry = glance && floorOf(glance.page, floor);
  return entry ? floorHtml(entry, { peek: PEEK }) : "";
}

/** @param {string} key "lr-high:2", "lr-relic:0", "lr-took:12:0" @returns {any} what the panel says (run-page-view.js peekHtml) */
export function lastRunPeek(key) {
  if (!glance || !key.startsWith(PEEK)) return null;
  const own = key.slice(PEEK.length);
  const [kind, at] = own.split(":");
  return (kind === "high" ? glance.cards[Number(at)] : pageEntry(glance.page, own)) ?? null;
}

/** @param {import("./registry.js?v=30").OverviewContext} ctx */
function model(ctx) {
  const at = currentView();
  const { climber, pool, index } = placeOf(ctx.byDateDesc, at);
  if (index < 0) return null;
  const played = new Set(ctx.byDateDesc.map(climberOf));
  glance = ctx.h.runGlance(pool[index]);
  return {
    run: glance,
    index,
    total: pool.length,
    climber,
    climbers: ctx.h.climbers().filter((c) => played.has(c.key)),
    isSample: ctx.h.isSample(),
    isOpen: at.isOpen === true,
    hasAllRelics: at.hasAllRelics === true,
  };
}

// The newest run is number 1, so "next" is the run played before it.
const ARROWS = Object.freeze({ newer: "m15 5-7 7 7 7", older: "m9 5 7 7-7 7" });

/** @param {"older"|"newer"} direction @param {boolean} isOff @param {string} describedBy  read out after a press, as focus stays on the arrow */
function arrow(direction, isOff, describedBy) {
  const label = direction === "older" ? "Next run (older)" : "Previous run (newer)";
  return `<button class="v-lr-arrow" type="button" data-lr-step="${direction}" aria-label="${label}" aria-describedby="${describedBy}" title="${label}"${isOff ? " disabled" : ""}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${ARROWS[direction]}"/></svg></button>`;
}

/** @param {{ src: string|null, isInked: boolean, isPainting?: boolean, iconHtml: string }} face */
function faceHtml(face) {
  if (!face.src) return face.iconHtml;
  const kind = face.isPainting ? "is-painting" : face.isInked ? "is-inked" : "";
  return `<img${kind ? ` class="${kind}"` : ""} src="${esc(face.src)}" alt="" decoding="async" draggable="false">`;
}

/** @param {number} index @returns {string} */
function heading(index) {
  if (index === 0) return "Last run";
  return index === 1 ? "The run before" : `${index} runs earlier`;
}

/** How many relics a narrow widget shows before "+N". */
const NARROW_RELICS = 7;
/** More relics than this take a row of their own under the cards. */
const FEW_RELICS = 7;

/** @param {ReadonlyArray<any>} relics @param {boolean} hasAll */
function relicRow(relics, hasAll) {
  if (relics.length === 0) return "";
  const rest = relics.length - NARROW_RELICS;
  const more = rest > 0 && !hasAll ? `<button class="v-lr-rest" type="button" data-lr-relics aria-label="Show ${rest} more relic${rest === 1 ? "" : "s"}">+${rest}</button>` : "";
  return `<div class="v-lr-relics"${hasAll ? " data-all" : ""}>${relicsHtml(relics, PEEK)}${more}</div>`;
}

/** @param {import("../../run-highlights.js?v=11").Highlight} item @param {number} i */
function card(item, i) {
  const copies = item.count > 1 ? `<span class="rp-card-count" aria-hidden="true">×${item.count}</span>` : "";
  const says = [item.label, item.enchant ? `enchanted with ${item.enchant.label}` : "", item.sub, item.count > 1 && !/copies/.test(item.sub) ? `${item.count} copies` : ""].filter(Boolean).join(", ");
  const why = item.why ? `<span class="v-lr-why" aria-hidden="true">${esc(item.why)}</span>` : "";
  return `<li data-rank="${item.rank}"><button type="button" data-peek="${PEEK}high:${i}" aria-label="${esc(says)}"><span class="rp-card-face">${cardFace(item)}</span>${copies}${why}</button></li>`;
}

/** What opens in place: "Path and cards", or the one of them this run has. @param {any} run */
const wholeOf = (run) => [run.board.acts.length ? "Path" : "", run.page.deck.length ? "Cards" : ""].filter(Boolean).join(" and ").replace(" and C", " and c");

/** @param {string} what @param {boolean} isOpen @param {string} id */
const openButton = (what, isOpen, id) => `<button class="v-btn v-lr-open" type="button" data-lr-open aria-expanded="${isOpen}" aria-controls="${id}-whole">${what}<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg></button>`;

/** The whole run, right here: its path and its deck in the order it was picked up. @param {any} run @param {boolean} isOpen @param {string} id */
const wholeRun = (run, isOpen, id) => `<div class="v-lr-whole" id="${id}-whole"${isOpen ? "" : " hidden"}>${isOpen ? `<div class="rb">${walkHtml(run.board, { peek: PEEK })}</div><div class="rp">${deckListHtml(run.page, "order", PEEK)}</div>` : ""}</div>`;

/** @param {NonNullable<ReturnType<typeof model>>|null} shown @param {{ order: number, key: string }} options */
export function lastRunHtml(shown, { order, key }) {
  if (!shown) return "";
  const id = `v-lr-${esc(key)}`;
  const { run, index, total, climber, climbers, isSample, hasAllRelics = false } = shown;
  // Small in the widget gallery: always as it is before anyone opens it.
  const isOpen = shown.isOpen === true && !key.startsWith("preview-");
  const { game, vitals, belt, relics } = run.board;
  const chips = climbers.length > 1 || climber !== ANYONE
    ? `<div class="v-lr-who" role="group" aria-label="Whose runs">
        <button class="v-lr-chip v-lr-chip--all" type="button" data-lr-climber="${ANYONE}" aria-pressed="${climber === ANYONE}">All</button>
        ${climbers.map((c) => `<button class="v-lr-chip" type="button" data-char="${esc(c.key)}" data-lr-climber="${esc(c.key)}" aria-pressed="${climber === c.key}" aria-label="${esc(c.name)}" title="${esc(c.name)}">${faceHtml(c.face)}</button>`).join("")}
      </div>`
    : "";
  const nav = total > 1 ? `<div class="v-lr-nav">${arrow("newer", index <= 0, `${id} ${id}-run`)}<span><b>${index + 1}</b> of ${total}</span>${arrow("older", index >= total - 1, `${id} ${id}-run`)}</div>` : "";
  const what = wholeOf(run);
  return `
    <section class="v-panel v-lr" data-reveal style="--r:${order}" data-char="${esc(run.charKey)}" aria-label="Last run">
      <div class="v-lr-body${relics.length > FEW_RELICS ? " has-many" : ""}">
        <div class="v-lr-plate">
          <span aria-hidden="true">${faceHtml(run.face)}</span>
          <strong class="v-stamp" data-result="${esc(run.result)}">${esc(run.resultLabel)}</strong>
        </div>
        <div class="v-lr-main" id="${id}-run">
          <h3 class="v-eyebrow" id="${id}">${heading(index)}${isSample ? ' <span class="v-lr-sample">Sample run, not yours</span>' : ` <span class="v-lr-date">${esc(run.date)}</span>`}</h3>
          <h4 class="v-lr-name">${esc(run.charName)}${run.mode ? `<span class="v-lr-mode">${esc(run.mode)}</span>` : ""}</h4>
          <p class="v-lr-fate">${esc(run.fate)}</p>
          <div class="v-lr-bar rb-bar">${vitalsHtml(vitals, game)}${beltHtml(belt, game, PEEK)}</div>
        </div>
        ${relicRow(relics, hasAllRelics)}
        <div class="v-lr-do">
          <button class="v-btn v-btn--primary" type="button" data-action="open-run" data-run-id="${esc(run.id)}">See the run</button>
          ${what ? openButton(what, isOpen, id) : ""}
        </div>
        ${chips || nav ? `<div class="v-lr-pick">${chips}${nav}</div>` : ""}
        ${run.cards.length ? `<ul class="v-lr-cards rp" aria-label="Cards that made this run">${run.cards.map(card).join("")}</ul>` : ""}
      </div>
      ${what ? wholeRun(run, isOpen, id) : ""}
    </section>`;
}

export const LAST_RUN_WIDGET = Object.freeze({
  id: "lastRun",
  title: "Last run",
  blurb: "Your newest run at a glance. Page through the ones before it, or follow one climber.",
  category: "progress",
  sizes: ["L", "W"],
  defaultSize: "W",
  reveals: true,
  needs: "One climb",
  previewWidth: 1040,
  model: (ctx) => model(ctx),
  html: (shown, options) => lastRunHtml(shown, options),
});
