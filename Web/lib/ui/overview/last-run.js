// The Overview's "Last run" widget (new look): the newest run at a glance,
// arrows that count on from it (2, 3, 4: each one older), and a climber to follow. Which run
// is showing is a place, not a preference, so it lives for the visit only; the
// climber is remembered on this device, apart from the layout, so picking one
// does not count as arranging the Overview.
// Styles: styles/src/surfaces/overview-last-run.css.

import { cardImg } from "../../card-faces.js?v=10";
import { gameKey } from "../../game.js?v=14";
import { esc } from "../html.js?v=1";

const CLIMBER_KEY = gameKey("vault.web.overview.lastrun.v1");
const ANYONE = "all";

/** @typedef {{ climber: string, runId: string|null }} LastRunView */

/** @returns {string} */
function savedClimber() {
  try {
    return window.localStorage.getItem(CLIMBER_KEY) || ANYONE;
  } catch {
    return ANYONE;
  }
}

/** @type {LastRunView|null} */
let view = null;
const currentView = () => (view ??= Object.freeze({ climber: savedClimber(), runId: null }));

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
  return { climber, runId: next === pool[0] ? null : String(next.id) };
}

/**
 * A press on the widget's arrows or climbers. The caller draws it again.
 * @param {Element} target @param {ReadonlyArray<any>} byDateDesc
 * @returns {string[]|null}  what to focus after redrawing, first choice first; null when it was not for this widget
 */
export function handleLastRunPress(target, byDateDesc) {
  const step = target.closest("[data-lr-step]")?.getAttribute("data-lr-step");
  if (step === "older" || step === "newer") {
    view = Object.freeze(stepped(byDateDesc, currentView(), step));
    return [`[data-lr-step="${step}"]:not([disabled])`, "[data-lr-step]:not([disabled])"];
  }
  const climber = target.closest("[data-lr-climber]")?.getAttribute("data-lr-climber");
  if (!climber) return null;
  view = Object.freeze({ climber, runId: null });
  try {
    window.localStorage.setItem(CLIMBER_KEY, climber);
  } catch {
    /* storage blocked: it lasts for this visit */
  }
  return ['[data-lr-climber][aria-pressed="true"]'];
}

/** The run on show, for the panels over its cards and relics. */
let glance = null;

/** @param {string} key "lr-card:2" or "lr-relic:0" @returns {any} what the panel says (run-page-view.js peekHtml) */
export function lastRunPeek(key) {
  const [kind, at] = key.split(":");
  return ({ "lr-card": glance?.cards, "lr-relic": glance?.relics })[kind]?.[Number(at)] ?? null;
}

/** @param {import("./registry.js?v=17").OverviewContext} ctx */
function model(ctx) {
  const { climber, pool, index } = placeOf(ctx.byDateDesc, currentView());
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
  };
}

// The newest run is number 1, so "next" is the run played before it.
const ARROWS = Object.freeze({ newer: "m15 5-7 7 7 7", older: "m9 5 7 7-7 7" });

/** @param {"older"|"newer"} direction @param {boolean} isOff @param {string} describedBy  read out after a press, as focus stays on the arrow */
function arrow(direction, isOff, describedBy) {
  const label = direction === "older" ? "Next run (older)" : "Previous run (newer)";
  return `<button class="v-lr-arrow" type="button" data-lr-step="${direction}" aria-label="${label}" aria-describedby="${describedBy}" title="${label}"${isOff ? " disabled" : ""}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${ARROWS[direction]}"/></svg></button>`;
}

/** @param {{ src: string|null, isInked: boolean, iconHtml: string }} face */
function faceHtml(face) {
  if (!face.src) return face.iconHtml;
  return `<img${face.isInked ? ' class="is-inked"' : ""} src="${esc(face.src)}" alt="" decoding="async" draggable="false">`;
}

/** @param {number} index @returns {string} */
function heading(index) {
  if (index === 0) return "Last run";
  return index === 1 ? "The run before" : `${index} runs earlier`;
}

/** @param {{ title: string, icon: string }} item @param {number} i */
const relic = (item, i) => `<li><button type="button" data-peek="lr-relic:${i}" aria-label="${esc(item.title)}"><img src="${esc(item.icon)}" alt="" width="34" height="34" loading="lazy" decoding="async"></button></li>`;
/** @param {{ label: string, src: string|null, large: string|null }} item @param {number} i */
const card = (item, i) => `<li><button type="button" data-peek="lr-card:${i}" aria-label="${esc(item.label)}">${cardImg(item)}</button></li>`;

/** @param {NonNullable<ReturnType<typeof model>>|null} shown @param {{ order: number, key: string }} options */
export function lastRunHtml(shown, { order, key }) {
  if (!shown) return "";
  const id = `v-lr-${esc(key)}`;
  const { run, index, total, climber, climbers, isSample } = shown;
  const chips = climbers.length > 1 || climber !== ANYONE
    ? `<div class="v-lr-who" role="group" aria-label="Whose runs">
        <button class="v-lr-chip v-lr-chip--all" type="button" data-lr-climber="${ANYONE}" aria-pressed="${climber === ANYONE}">All</button>
        ${climbers.map((c) => `<button class="v-lr-chip" type="button" data-char="${esc(c.key)}" data-lr-climber="${esc(c.key)}" aria-pressed="${climber === c.key}" aria-label="${esc(c.name)}" title="${esc(c.name)}">${faceHtml(c.face)}</button>`).join("")}
      </div>`
    : "";
  return `
    <section class="v-panel v-lr" data-reveal style="--r:${order}" data-char="${esc(run.charKey)}" aria-label="Last run">
      <header class="v-lr-head">
        <h3 class="v-eyebrow" id="${id}">${heading(index)}${isSample ? ' <span class="v-lr-sample">Sample run, not yours</span>' : ""}</h3>
        ${chips}
        ${total > 1 ? `<div class="v-lr-nav">${arrow("newer", index <= 0, `${id} ${id}-run`)}<span><b>${index + 1}</b> of ${total}</span>${arrow("older", index >= total - 1, `${id} ${id}-run`)}</div>` : ""}
      </header>
      <div class="v-lr-body">
        <span class="v-lr-plate" aria-hidden="true">${faceHtml(run.face)}</span>
        <div class="v-lr-main" id="${id}-run">
          <p class="v-lr-date">${esc(run.date)}</p>
          <h4 class="v-lr-name">${esc(run.charName)}${run.mode ? `<span class="v-lr-mode">${esc(run.mode)}</span>` : ""}</h4>
          <p class="v-lr-fate">${esc(run.fate)}</p>
          <p class="v-lr-facts">${run.facts.map((fact) => `<span>${esc(fact)}</span>`).join("")}</p>
          ${run.relics.length ? `<ul class="v-lr-relics" aria-label="Relics">${run.relics.map(relic).join("")}${run.moreRelics > 0 ? `<li class="v-lr-more">+${run.moreRelics}</li>` : ""}</ul>` : ""}
        </div>
        ${run.cards.length ? `<ul class="v-lr-cards" aria-label="Cards from the deck">${run.cards.map(card).join("")}</ul>` : ""}
        <div class="v-lr-end">
          <span class="v-stamp" data-result="${esc(run.result)}">${esc(run.resultLabel)}</span>
          <button class="v-btn" type="button" data-action="open-run" data-run-id="${esc(run.id)}">See the run</button>
        </div>
      </div>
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
