// Overview widgets about how you build a deck (new look):
//   signature  the cards one climber takes most when they are on offer
//   decks      the shape of the decks you win with
//   skips      how often you pass on a card reward, and how those climbs went
//   campfires  rest or upgrade, act by act
// Numbers come from habits-model.js; names and art from the page (ctx.h).
// Styles: styles/src/surfaces/overview-habits.css (card faces reuse the
// "Picks that win" pieces in overview-showcase.css).

import { cardFaces, cardImg } from "../../card-faces.js?v=20";
import { IS_FIRST_GAME, THIS_GAME } from "../../game.js?v=27";
import { esc, fixed } from "../html.js?v=1";
import { DECK_BINS, DECK_MIN_WINS, SIGNATURE_MIN_OFFERS, SKIP_MIN_RUNS, campfireModel, deckModel, signatureModel, skipModel } from "./habits-model.js?v=5";
import { plural, titleFromSlug } from "./numbers.js?v=5";
import { notePeek } from "./peek-book.js?v=5";
import { hasFinePointer } from "./pointer.js?v=5";

/** Bars in the deck-size graph on a touch screen: seven across a phone are each wide enough to press. */
const TOUCH_DECK_BINS = 7;
/** Climbers offered as chips: the roster is at most this long. */
const MAX_CHIPS = 8;

/**
 * The climbers a chip can pick: the game's own. A climber a mod added has
 * runs but no place in the widget's settings, so a chip for it would do nothing.
 * @param {ReadonlyArray<{ key: string, runs: number }>} climbers @param {any} ctx
 */
function chipClimbers(climbers, ctx) {
  return climbers
    .filter((climber) => THIS_GAME.roster.includes(climber.key))
    .slice(0, MAX_CHIPS)
    .map((climber) => ({ ...climber, name: ctx.h.characterName(climber.key) }));
}

/** @param {any} ctx  OverviewContext @param {Readonly<Record<string, string>>} settings */
function signatureView(ctx, settings) {
  const model = signatureModel(ctx.runs, settings.climber);
  return {
    ...model,
    name: model.climber ? ctx.h.characterName(model.climber) : "",
    climbers: chipClimbers(model.climbers, ctx),
    rows: model.rows.map((row) => ({ ...row, label: ctx.h.cardLabel(row.id), ...cardFaces(ctx.h.cardImageSrc(row.id)) })),
  };
}

/** @param {ReturnType<typeof signatureView>["rows"][number]} row */
function signaturePeek(row) {
  return {
    ...row,
    rows: [
      { label: "Taken", value: `${row.picked} of ${plural(row.offered, "offer")}` },
      { label: "Climbs with it", value: `${plural(row.wins, "win")} in ${row.runs}` },
    ],
  };
}

/** @param {ReturnType<typeof signatureView>["rows"][number]} row @param {number} index @param {string} key the widget's own key */
function signatureCard(row, index, key) {
  const pct = fixed(row.rate * 100, 0);
  return `
        <li class="v-pick v-sig">
          <button class="v-pick-art" type="button" data-peek="${esc(notePeek(`${key}:sig:${index}`, signaturePeek(row)))}" aria-label="${esc(`${row.label}, taken ${row.picked} of ${row.offered} times it was offered`)}">${cardImg(row)}</button>
          <span class="v-pick-name">${esc(row.label)}</span>
          <span class="v-sig-rate">${pct}<small>%</small></span>
          <span class="v-meter v-sig-bar" aria-hidden="true"><i class="v-meter-fill" style="--p:${row.rate.toFixed(4)};--i:${index}"></i></span>
          <span class="v-pick-n">${row.picked} of ${row.offered} offers</span>
        </li>`;
}

/** @param {ReturnType<typeof signatureView>} model */
function climberChips(model) {
  if (model.climbers.length < 2) return "";
  return `
      <div class="v-sc-chips is-wrap" role="group" aria-label="Climber">
        ${model.climbers
          .map((c) => `<button class="v-sc-chip" type="button" data-ov-set="climber" data-value="${esc(c.key)}" aria-pressed="${c.key === model.climber}">${esc(c.name)}</button>`)
          .join("")}
      </div>`;
}

/** @param {ReturnType<typeof signatureView>} model @param {{ order: number, key: string }} options */
function signatureHtml(model, { order, key }) {
  if (!model.climber) {
    return `<section class="v-panel v-sigs" data-reveal style="--r:${order}"><p class="v-eyebrow">Signature cards</p><p class="v-widget-needs">Needs card rewards from your save files to show anything.</p></section>`;
  }
  const body = model.rows.length > 0
    ? `<ol class="v-picks-row v-sig-row">${model.rows.map((row, index) => signatureCard(row, index, key)).join("")}</ol>
      <p class="v-sc-note">How often ${esc(model.name)} takes a card when a fight offers it, across ${plural(model.offers, "reward")}. Cards seen fewer than ${SIGNATURE_MIN_OFFERS} times are left out.</p>`
    : `<p class="v-widget-needs">${esc(model.name)} needs a few more card rewards before a favorite shows.</p>`;
  return `
    <section class="v-panel v-sigs" data-reveal style="--r:${order}" aria-label="The cards ${esc(model.name)} takes most">
      <header class="v-sc-head">
        <div><p class="v-eyebrow">Signature cards</p><h3 class="v-sc-title">What ${esc(model.name)} reaches for</h3></div>
        ${climberChips(model)}
      </header>
      ${body}
    </section>`;
}

// ---- Winning decks --------------------------------------------------------------------

/** @param {any} ctx @param {Readonly<Record<string, string>>} settings */
function deckView(ctx, settings) {
  // On a touch screen each bar is pressed with a fingertip: fewer, wider bars.
  const model = deckModel(ctx.runs, settings.climber, hasFinePointer() ? DECK_BINS : TOUCH_DECK_BINS);
  return {
    ...model,
    name: model.climber === "all" ? "" : ctx.h.characterName(model.climber),
    climbers: chipClimbers(model.climbers, ctx),
  };
}

/** "20 to 22 cards", or "21 cards" for a bar one size wide. @param {{ from: number, to: number }} bin */
const binText = (bin) => (bin.from === bin.to ? plural(bin.from, "card") : `${bin.from} to ${bin.to} cards`);

/** @param {ReturnType<typeof deckView>} model @param {string} key the widget's own key */
function deckBars(model, key) {
  const top = Math.max(1, ...model.bins.map((bin) => bin.count));
  return model.bins
    .map((bin, index) => {
      // The size the title names: a typical size between two bars (20.5) is said, and drawn, as 21.
      const typical = Math.round(model.median);
      const isTypical = typical >= bin.from && typical <= bin.to;
      const peek = notePeek(`${key}:deck:${index}`, { title: binText(bin), sub: isTypical ? "Your typical winning deck" : "", rows: [{ label: "Wins", value: String(bin.count) }] });
      return `
          <li class="v-hist-col">
            <button class="v-hist-bar${isTypical ? " is-typical" : ""}" type="button" data-peek="${esc(peek)}" aria-label="${esc(`${binText(bin)}: ${plural(bin.count, "win")}`)}"><i style="--h:${(bin.count / top).toFixed(4)};--i:${index}"></i></button>
            <span class="v-hist-tick">${bin.from}</span>
          </li>`;
    })
    .join("");
}

/** @param {ReturnType<typeof deckView>} model */
function deckChips(model) {
  if (model.climbers.length < 2) return "";
  const chip = (value, label) => `<button class="v-sc-chip" type="button" data-ov-set="climber" data-value="${esc(value)}" aria-pressed="${value === model.climber}">${esc(label)}</button>`;
  return `
      <div class="v-sc-chips is-wrap" role="group" aria-label="Climber">
        ${chip("all", "Everyone")}${model.climbers.map((c) => chip(c.key, c.name)).join("")}
      </div>`;
}

/** @param {ReturnType<typeof deckView>} model @param {{ order: number, key: string }} options */
function deckHtml(model, { order, key }) {
  const who = model.name || "You";
  const head = (title) => `
      <header class="v-sc-head">
        <div><p class="v-eyebrow">Winning decks</p><h3 class="v-sc-title">${title}</h3></div>
        ${deckChips(model)}
      </header>`;
  if (model.wins < DECK_MIN_WINS) {
    return `<section class="v-panel v-decks" data-reveal style="--r:${order}">${head("Not enough wins yet")}<p class="v-widget-needs">Needs ${DECK_MIN_WINS} wins${model.name ? ` with ${esc(model.name)}` : ""} to show the shape of a winning deck. ${plural(model.wins, "win")} so far.</p></section>`;
  }
  const deep = model.deepLosses
    ? `<li><b>${fixed(model.deepLosses.median, 0)}</b> cards when a climb died in the last act <small>(${plural(model.deepLosses.runs, "climb")})</small></li>`
    : "";
  // Zero across every win is a save that does not say, more often than a player who never removes.
  const removed = model.removed !== null && model.removed > 0 ? `<li><b>${fixed(model.removed)}</b> cards removed a win</li>` : "";
  return `
    <section class="v-panel v-decks" data-reveal style="--r:${order}" aria-label="The decks ${esc(who)} won with">
      ${head(`${esc(who)} ${model.name ? "wins" : "win"} with ${fixed(model.median, 0)} cards`)}
      <ol class="v-hist" aria-label="Winning decks by size">${deckBars(model, key)}</ol>
      <p class="v-hist-axis">Cards in the deck at the end of ${plural(model.wins, "win")}. Gold is the typical one.</p>
      <ul class="v-sc-facts">
        <li><b>${fixed(model.upgradedShare * 100, 0)}%</b> of the cards upgraded</li>
        ${removed}
        ${deep}
      </ul>
    </section>`;
}

// ---- Card skips -------------------------------------------------------------------------

const BAND_NAMES = Object.freeze(["Fewest skips", "In between", "Most skips"]);

/** "0 to 18%" @param {{ from: number, to: number }} band */
function bandRange(band) {
  const from = fixed(band.from * 100, 0);
  const to = fixed(band.to * 100, 0);
  return from === to ? `${from}% skipped` : `${from} to ${to}% skipped`;
}

/** @param {import("./habits-model.js").SkipBand} band @param {number} index */
function bandRow(band, index) {
  return `
        <li class="v-skip-band">
          <span class="v-skip-name">${BAND_NAMES[index]}</span>
          <span class="v-skip-range">${bandRange(band)}</span>
          <span class="v-wl-bar v-skip-bar" aria-hidden="true"><i class="is-win" style="flex-grow:${band.wins}"></i><i class="is-loss" style="flex-grow:${band.runs - band.wins}"></i></span>
          <b class="v-skip-rate">${fixed(band.rate * 100, 0)}<small>% won</small></b>
          <span class="v-skip-n">${band.wins} of ${plural(band.runs, "climb")}</span>
        </li>`;
}

/** @param {import("./habits-model.js").SkipModel} model @param {{ order: number }} options */
function skipHtml(model, { order }) {
  if (model.rewards === 0) {
    return `<section class="v-panel v-skips" data-reveal style="--r:${order}"><p class="v-eyebrow">Card skips</p><p class="v-widget-needs">Needs card rewards from your save files to show anything.</p></section>`;
  }
  const bands = model.bands.length > 0
    ? `<ol class="v-skip-bands">${model.bands.map(bandRow).join("")}</ol>
      <p class="v-sc-note">Your climbs with 5 or more rewards, split in thirds by how often you skipped. It shows what you did, not what makes a climb win.</p>`
    : model.runs >= SKIP_MIN_RUNS
      ? '<p class="v-sc-note">Your climbs skip about the same share of rewards, so there is no "fewest" and "most" to set side by side yet.</p>'
      : `<p class="v-sc-note">After ${SKIP_MIN_RUNS} longer climbs this splits them by how often you skipped. ${plural(model.runs, "climb")} so far.</p>`;
  return `
    <section class="v-panel v-skips" data-reveal style="--r:${order}" aria-label="How often you skip a card reward">
      <header class="v-sc-head">
        <div><p class="v-eyebrow">Card skips</p><h3 class="v-sc-title">You skip ${fixed(model.share * 100, 0)}% of rewards</h3></div>
      </header>
      <div class="v-skip-total">
        <span class="v-meter" aria-hidden="true"><i class="v-meter-fill" style="--p:${model.share.toFixed(4)}"></i></span>
        <span class="v-skip-count"><b>${model.skipped}</b> of ${plural(model.rewards, "reward")} passed on</span>
      </div>
      ${bands}
    </section>`;
}

// ---- Campfires --------------------------------------------------------------------------

const FIRE_KINDS = Object.freeze({ rest: "Rest", smith: "Upgrade", other: "Other" });
const HABIT_NAMES = Object.freeze({ rest: "Mostly rested", smith: "Mostly upgraded" });

/** A part narrower than this share of its bar has no room for its number (the legend and the tip still say it). */
const LABEL_MIN_SHARE = 0.1;

/** One act's choices as a stacked bar, each part labeled with its count. @param {import("./habits-model.js").ActFires} act */
function actRow(act) {
  const total = act.rest + act.smith + act.other;
  const part = (kind) => {
    if (act[kind] === 0) return "";
    const label = act[kind] / total >= LABEL_MIN_SHARE ? `<span>${act[kind]}</span>` : "";
    return `<i class="is-${kind}" style="flex-grow:${act[kind]}" title="${FIRE_KINDS[kind]}: ${act[kind]}">${label}</i>`;
  };
  return `
        <li class="v-fire-act">
          <span class="v-fire-name">Act ${act.act}</span>
          <span class="v-fire-stack" role="img" aria-label="${esc(`Act ${act.act}: ${act.rest} rests, ${act.smith} upgrades, ${act.other} other, of ${total}`)}">${part("rest")}${part("smith")}${part("other")}</span>
        </li>`;
}

/** @param {import("./habits-model.js").FireHabit} habit */
function habitTile(habit) {
  const rate = habit.runs > 0 ? `${fixed(habit.rate * 100, 0)}<small>% won</small>` : "<small>no climbs yet</small>";
  return `<li class="v-fire-habit" data-kind="${habit.key}"><span class="v-fire-habit-name">${HABIT_NAMES[habit.key]}</span><b class="v-fire-habit-rate">${rate}</b><span class="v-fire-habit-n">${habit.wins} of ${plural(habit.runs, "climb")}</span></li>`;
}

/** @param {import("./habits-model.js").CampfireModel} model @param {{ order: number }} options */
function campfireHtml(model, { order }) {
  if (model.fires === 0) {
    return `<section class="v-panel v-fires" data-reveal style="--r:${order}"><p class="v-eyebrow">Campfires</p><p class="v-widget-needs">Needs runs read out of your save folder: they keep what you chose at each campfire.</p></section>`;
  }
  const restShare = model.rest / model.fires;
  const legend = Object.entries(FIRE_KINDS)
    .filter(([kind]) => model[kind] > 0)
    .map(([kind, label]) => `<li><i class="is-${kind}"></i>${label} <b>${model[kind]}</b></li>`)
    .join("");
  return `
    <section class="v-panel v-fires" data-reveal style="--r:${order}" aria-label="What you do at campfires">
      <header class="v-sc-head">
        <div><p class="v-eyebrow">Campfires</p><h3 class="v-sc-title">You rest at ${fixed(restShare * 100, 0)}% of campfires</h3></div>
      </header>
      <ul class="v-fire-legend">${legend}</ul>
      <ol class="v-fire-acts">${model.acts.map(actRow).join("")}</ol>
      <ul class="v-fire-habits">${model.habits.map(habitTile).join("")}</ul>
      <p class="v-sc-note">Climbs with two or more campfires, by what you chose more often. It shows what you did, not what makes a climb win.</p>
    </section>`;
}

/** @param {ReadonlyArray<string>} roster the game's climbers */
export function habitWidgets(roster) {
  const climberNames = Object.fromEntries(roster.map((key) => [key, titleFromSlug(key)]));
  // The first game's saves are not read for campfire choices, so its side has no Campfires widget.
  const offered = (widget) => !(IS_FIRST_GAME && widget.id === "campfires");
  return Object.freeze([
    {
      id: "signature",
      title: "Signature cards",
      blurb: "The cards each climber takes most when a fight offers them, with their art.",
      category: "cards-relics",
      sizes: ["M", "L", "W"],
      defaultSize: "L",
      reveals: true,
      needs: "Card rewards from your save files",
      settings: { climber: { type: "choice", options: ["auto", ...roster], default: "auto" } },
      settingLabels: { climber: { label: "Climber", options: { auto: "Most played", ...climberNames } } },
      model: (ctx, settings) => signatureView(ctx, settings),
      html: (model, options) => signatureHtml(model, options),
    },
    {
      id: "decks",
      title: "Winning decks",
      blurb: "The shape of the decks you win with: how many cards, how many upgraded, how many you removed.",
      category: "cards-relics",
      sizes: ["M", "L", "W"],
      defaultSize: "M",
      reveals: true,
      needs: `${DECK_MIN_WINS} wins`,
      settings: { climber: { type: "choice", options: ["all", ...roster], default: "all" } },
      settingLabels: { climber: { label: "Climber", options: { all: "Everyone", ...climberNames } } },
      model: (ctx, settings) => deckView(ctx, settings),
      html: (model, options) => deckHtml(model, options),
    },
    {
      id: "skips",
      title: "Card skips",
      blurb: "How often you pass on a card reward, and how the climbs went when you skipped least and most.",
      category: "cards-relics",
      sizes: ["M", "L"],
      defaultSize: "M",
      reveals: true,
      needs: "Card rewards from your save files",
      model: (ctx) => skipModel(ctx.runs),
      html: (model, options) => skipHtml(model, options),
    },
    {
      id: "campfires",
      title: "Campfires",
      blurb: "Rest or upgrade: what you choose at campfires in each act, and how those climbs went.",
      category: "paths",
      sizes: ["M", "L"],
      defaultSize: "M",
      reveals: true,
      needs: "Runs read from your save folder",
      model: (ctx) => campfireModel(ctx.runs),
      html: (model, options) => campfireHtml(model, options),
    },
  ].filter(offered));
}
