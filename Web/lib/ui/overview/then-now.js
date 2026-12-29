// The "Then and now" widget: one climber's record in Slay the Spire beside
// their record in Slay the Spire 2, on the first game's Overview. Shown once
// this browser holds runs of both games. The banner's climber leads; a
// climber the second game does not have (Watcher) gives way to the shared one
// with the most climbs. Styles: styles/src/surfaces/overview-then-now.css.

import { GAMES } from "../../game.js?v=14";
import { climberRecord, climberToCompare, clock } from "../../then-now.js?v=14";
import { esc } from "../html.js?v=1";
import { STAGE_ACTOR_ART } from "../stage-actors.js?v=2";
import { sectionTitleHtml } from "../views.js?v=10";

const SHARED = Object.freeze(GAMES[1].roster.filter((key) => GAMES[2].roster.includes(key)));

/** @param {import("./registry.js").OverviewContext} ctx */
function model(ctx) {
  const now = ctx.h.otherGameRuns();
  if (now.length === 0) return null;
  const climber = climberToCompare(ctx.runs, now, SHARED, ctx.h.bannerClimber());
  if (!climber) return null;
  return { climber, name: ctx.h.characterName(climber), then: climberRecord(ctx.runs, climber), now: climberRecord(now, climber) };
}

/** Which side is better: 1, 2 or 0 for neither. @param {number | null} then @param {number | null} now @param {boolean} lowWins */
function better(then, now, lowWins) {
  if (then === null || now === null || then === now) return 0;
  return then > now !== lowWins ? 1 : 2;
}

/** @param {string} label @param {string} then @param {string} now @param {0 | 1 | 2} [best] both values are HTML */
function row(label, then, now, best = 0) {
  return `
        <div class="v-tn-row" role="row">
          <b role="cell"${best === 1 ? ' class="is-better"' : ""}>${then}</b>
          <span role="rowheader">${esc(label)}</span>
          <b role="cell"${best === 2 ? ' class="is-better"' : ""}>${now}</b>
        </div>`;
}

/** @param {number | null} level @param {1 | 2} game */
const highest = (level, game) => (level === null ? "—" : `A${level}<small>of ${GAMES[game].maxAscension}</small>`);
/** @param {import("../../then-now.js").ClimberRecord} record */
const rate = (record) => (record.climbs > 0 ? `${record.winratePct.toFixed(1)}%` : "—");
/** @param {1 | 2} game */
const logo = (game) => `<img class="v-tn-logo" src="${GAMES[game].logo}" width="${GAMES[game].logoSize.width}" height="${GAMES[game].logoSize.height}" alt="${esc(GAMES[game].title)}" loading="lazy" decoding="async" draggable="false">`;

/** @param {NonNullable<ReturnType<typeof model>>} shown @param {number} order */
function html(shown, order) {
  const { climber, name, then, now } = shown;
  const rateBest = then.climbs > 0 && now.climbs > 0 ? better(then.winratePct, now.winratePct, false) : 0;
  return `
    ${sectionTitleHtml("Then and now", `your ${name} in both games`)}
    <div class="v-tn" data-char="${esc(climber)}" data-reveal style="--r:${order}">
      <div class="v-tn-side v-tn-side--then">
        <img class="v-tn-painting" src="${GAMES[1].assetBase}/paintings/${esc(climber)}.webp" width="1600" height="1000" alt="" loading="lazy" decoding="async" draggable="false">
        ${logo(1)}
      </div>
      <div class="v-tn-rows" role="table" aria-label="${esc(name)} in Slay the Spire, then in Slay the Spire 2">
        ${row("Climbs", then.climbs.toLocaleString("en-US"), now.climbs.toLocaleString("en-US"))}
        ${row("Win rate", rate(then), rate(now), rateBest)}
        ${row("Highest win", highest(then.highestWin, 1), highest(now.highestWin, 2))}
        ${row("Fastest standard win", clock(then.fastestSeconds), clock(now.fastestSeconds), better(then.fastestSeconds, now.fastestSeconds, true))}
      </div>
      <div class="v-tn-side v-tn-side--now">
        <img class="v-tn-figure" src="${esc(STAGE_ACTOR_ART[climber].src)}" width="${STAGE_ACTOR_ART[climber].width}" height="${STAGE_ACTOR_ART[climber].height}" alt="" loading="lazy" decoding="async" draggable="false">
        ${logo(2)}
      </div>
    </div>`;
}

export const THEN_NOW_WIDGET = Object.freeze({
  id: "thenNow",
  title: "Then and now",
  blurb: "One climber's record in both games, side by side.",
  category: "characters",
  sizes: Object.freeze(["W"]),
  defaultSize: "W",
  titled: "start",
  reveals: true,
  needs: "Runs from both games",
  model,
  html: (/** @type {ReturnType<typeof model>} */ shown, /** @type {{ order: number }} */ { order }) => (shown ? html(shown, order) : ""),
});
