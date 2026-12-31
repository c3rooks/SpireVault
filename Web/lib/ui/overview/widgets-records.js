// Overview widgets about what you have achieved (new look):
//   trophies  your records as plaques; each opens the run it was set in
//   goal      a goal you set yourself, with how far along you are
// Numbers come from records-model.js; faces and names from the page (ctx.h).
// Styles: styles/src/surfaces/overview-records.css.

import { THIS_GAME } from "../../game.js?v=27";
import { esc } from "../html.js?v=1";
import { GOALS, GOAL_LABELS, goalModel } from "./goals-model.js?v=5";
import { recordsModel } from "./records-model.js?v=5";

const DATE = Object.freeze({ month: "short", day: "numeric", year: "numeric" });
/** Each record's ink, by what it celebrates. */
const TONES = Object.freeze({ fastest: "info", ascension: "gold", streak: "win", closest: "loss", lean: "violet", big: "violet", relics: "gold" });

/** "Nov 12, 2026", "" for a run with no date. @param {number} when */
function dateText(when) {
  return Number.isFinite(when) ? new Date(when).toLocaleDateString("en-US", DATE) : "";
}

/** @param {{ src: string|null, isInked?: boolean, iconHtml: string }|undefined} face */
function faceHtml(face) {
  if (!face) return "";
  if (!face.src) return face.iconHtml;
  return `<img${face.isInked ? ' class="is-inked"' : ""} src="${esc(face.src)}" alt="" loading="lazy" decoding="async" draggable="false">`;
}

/** @param {any} ctx  OverviewContext */
function trophyView(ctx) {
  const climbers = new Map(ctx.h.climbers().map((climber) => [climber.key, climber]));
  return {
    climbs: ctx.runs.length,
    rows: recordsModel(ctx.runs, { isLadderRun: ctx.h.isLadderRun }).map((row) => ({
      ...row,
      climber: climbers.get(row.character)?.name ?? ctx.h.characterName(row.character),
      face: climbers.get(row.character)?.face,
      date: dateText(row.when),
    })),
  };
}

/** @param {ReturnType<typeof trophyView>["rows"][number]} row @param {number} index */
function plaqueHtml(row, index) {
  const who = [row.climber, row.date].filter(Boolean).join(", ");
  const label = `${row.title}: ${row.value}${row.unit ? ` ${row.unit}` : ""}. ${who}. Open this run.`;
  return `
        <li>
          <button class="v-trophy" type="button" data-action="open-run" data-run-id="${esc(row.runId)}" data-tone="${TONES[row.kind] || "gold"}" style="--i:${index}" aria-label="${esc(label)}">
            <span class="v-trophy-face" aria-hidden="true">${faceHtml(row.face)}</span>
            <span class="v-trophy-title">${esc(row.title)}</span>
            <span class="v-trophy-value">${esc(row.value)}${row.unit ? `<small>${esc(row.unit)}</small>` : ""}</span>
            <span class="v-trophy-detail">${esc(row.detail)}</span>
            <span class="v-trophy-who">${esc(who)}</span>
          </button>
        </li>`;
}

/** @param {ReturnType<typeof trophyView>} model @param {{ order: number }} options */
function trophyHtml(model, { order }) {
  if (model.rows.length === 0) {
    return `<section class="v-panel v-trophies" data-reveal style="--r:${order}"><p class="v-eyebrow">Trophy shelf</p><p class="v-widget-needs">Your records land here after your first climb.</p></section>`;
  }
  return `
    <section class="v-panel v-trophies" data-reveal style="--r:${order}" aria-label="Your records">
      <header class="v-sc-head">
        <div><p class="v-eyebrow">Trophy shelf</p><h3 class="v-sc-title">Your records</h3></div>
        <span class="v-chip">Each one opens its run</span>
      </header>
      <ul class="v-trophy-list">${model.rows.map(plaqueHtml).join("")}</ul>
    </section>`;
}

// ---- Goal ---------------------------------------------------------------------------

/** @param {any} ctx  OverviewContext @param {Readonly<Record<string, string>>} settings */
function goalView(ctx, settings) {
  const model = goalModel(ctx.runs, settings, {
    now: ctx.now,
    roster: THIS_GAME.roster,
    maxAscension: THIS_GAME.maxAscension,
    isLadderRun: ctx.h.isLadderRun,
  });
  const climbers = new Map(ctx.h.climbers().map((climber) => [climber.key, climber]));
  const pips = model.pips
    ? model.pips.map((pip) => ({ ...pip, name: climbers.get(pip.key)?.name ?? ctx.h.characterName(pip.key), face: climbers.get(pip.key)?.face }))
    : null;
  return { ...model, pips };
}

/** @param {NonNullable<ReturnType<typeof goalView>["pips"]>} pips */
function pipsHtml(pips) {
  return `
      <ul class="v-goal-pips" aria-label="Climbers">
        ${pips
          .map((pip) => `<li class="v-goal-pip${pip.isDone ? " is-done" : ""}" title="${esc(pip.name)}"><span aria-hidden="true">${faceHtml(pip.face)}</span><span class="v-sr">${esc(pip.name)}: ${pip.isDone ? "done" : "not yet"}</span></li>`)
          .join("")}
      </ul>`;
}

/** @param {ReturnType<typeof goalView>} model @param {{ order: number }} options */
function goalHtml(model, { order }) {
  const shown = Math.min(model.value, model.target);
  return `
    <section class="v-panel v-goal${model.isDone ? " is-done" : ""}" data-reveal style="--r:${order}" aria-label="Goal: ${esc(model.text)}">
      <div class="v-goal-top">
        <p class="v-eyebrow">Goal</p>
        ${model.isDone ? '<span class="v-goal-stamp">Done</span>' : ""}
      </div>
      <h3 class="v-goal-text">${esc(model.text)}</h3>
      <div class="v-goal-row">
        <span class="v-meter v-goal-meter" role="progressbar" aria-valuemin="0" aria-valuemax="${model.target}" aria-valuenow="${shown}" aria-label="${esc(model.text)}"><i class="v-meter-fill" style="--p:${model.share.toFixed(4)}"></i></span>
        <b class="v-goal-num">${shown}<small> of ${model.target}</small></b>
      </div>
      ${model.pips ? pipsHtml(model.pips) : ""}
      ${model.note ? `<p class="v-sc-note">${esc(model.note)}</p>` : ""}
    </section>`;
}

export const RECORD_WIDGETS = Object.freeze([
  {
    id: "trophies",
    title: "Trophy shelf",
    blurb: "Your records: fastest win, highest ascension, longest streak, closest call and more. Each one opens its run.",
    category: "progress",
    sizes: ["M", "L", "W"],
    defaultSize: "W",
    reveals: true,
    needs: "One climb",
    model: (ctx) => trophyView(ctx),
    html: (model, options) => trophyHtml(model, options),
  },
  {
    id: "goal",
    title: "Goal",
    blurb: "Set yourself a goal (wins, a streak, an ascension, every climber) and watch the bar fill.",
    category: "progress",
    sizes: ["S", "M", "L"],
    defaultSize: "M",
    repeatable: true,
    reveals: true,
    needs: "",
    settings: {
      goal: { type: "choice", options: GOALS, default: "wins" },
      target: { type: "number", min: 1, max: 1000, default: 10 },
    },
    settingLabels: { goal: { label: "Goal", options: GOAL_LABELS }, target: { label: "Number or level" } },
    nameSetting: "goal",
    setup: true,
    // "Win with every climber" has no number to reach.
    usesSetting: (name, settings) => name !== "target" || settings.goal !== "roster",
    model: (ctx, settings) => goalView(ctx, settings),
    html: (model, options) => goalHtml(model, options),
  },
]);
