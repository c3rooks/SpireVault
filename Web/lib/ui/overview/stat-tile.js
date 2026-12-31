// The stat tile (new look): "Build your own stat". One number the player
// picks, over the climber, time range and party they pick. S only: one number
// needs no more room, and a board can hold as many tiles as it likes.
// Numbers come from stat-model.js.
// Styles: styles/src/surfaces/overview-widgets.css.

import { IS_FIRST_GAME, THIS_GAME } from "../../game.js?v=27";
import { esc } from "../html.js?v=1";
import { titleFromSlug } from "./numbers.js?v=5";
import { PARTIES, PARTY_LABELS, SPANS, SPAN_LABELS } from "./scope.js?v=5";
import { STAT_CHOICES, statModel } from "./stat-model.js?v=5";

const CLIMBER_LABELS = Object.freeze({
  all: "Every climber",
  ...Object.fromEntries(THIS_GAME.roster.map((key) => [key, titleFromSlug(key)])),
});

/** Solo or co-op is a Slay the Spire 2 question: the first game has no co-op. */
const PARTY_SETTING = IS_FIRST_GAME ? {} : { party: { type: "choice", options: PARTIES, default: "all" } };
const PARTY_LABEL = IS_FIRST_GAME ? {} : { party: { label: "Party", options: PARTY_LABELS } };

/** @param {import("./stat-model.js").StatModel} model @param {number} order */
function statHtml(model, order) {
  return `
    <section class="v-panel v-stat" data-tone="${esc(model.tone)}" data-reveal style="--r:${order}">
      <p class="v-eyebrow">${esc(model.label)}</p>${model.scope ? `
      <p class="v-stat-scope">${esc(model.scope)}</p>` : ""}
      <p class="v-stat-row">
        <span class="v-stat-value">${esc(model.value)}${model.unit ? `<small>${esc(model.unit)}</small>` : ""}</span>
        <span class="v-stat-note">${esc(model.note)}</span>
      </p>
    </section>`;
}

/** The widget definition, in the shape registry.js expects. */
export const STAT_WIDGET = Object.freeze({
  id: "stat",
  title: "Stat tile",
  blurb: "Build your own stat: pick a number, then a climber and a time range.",
  category: "progress",
  sizes: ["S"],
  defaultSize: "S",
  repeatable: true,
  reveals: true,
  needs: "One climb",
  settings: {
    stat: { type: "choice", options: Object.keys(STAT_CHOICES), default: "climbs" },
    climber: { type: "choice", options: ["all", ...THIS_GAME.roster], default: "all" },
    span: { type: "choice", options: SPANS, default: "all" },
    ...PARTY_SETTING,
  },
  settingLabels: {
    stat: { label: "Show", options: STAT_CHOICES },
    climber: { label: "Climber", options: CLIMBER_LABELS },
    span: { label: "Time", options: SPAN_LABELS },
    ...PARTY_LABEL,
  },
  nameSetting: "stat",
  // A stat to build: its settings open as soon as it is added.
  setup: true,
  model: (ctx, settings) => statModel(ctx, settings),
  html: (model, { order }) => statHtml(model, order),
});
