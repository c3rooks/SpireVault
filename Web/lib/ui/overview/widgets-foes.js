// Overview widgets about the enemies (new look):
//   nemesis  what ends your climbs, or what costs the most HP, in the game's own art
//   bosses   your record against every boss (or elite) you have met, act by act
// Numbers come from foes-model.js; names and pictures from the page
// (ctx.h.fight), so the widgets read nothing global.
// Styles: styles/src/surfaces/overview-foes.css.

import { esc, fixed } from "../html.js?v=1";
import { HP_MIN_FIGHTS, bossModel, nemesisModel } from "./foes-model.js?v=5";
import { plural } from "./numbers.js?v=5";
import { notePeek } from "./peek-book.js?v=5";

const VIEWS = Object.freeze({ kills: "Ends climbs", hp: "Costs most HP" });
const KINDS = Object.freeze({ boss: "Bosses", elite: "Elites" });
const TYPE_WORDS = Object.freeze({ boss: "Boss", elite: "Elite", combat: "Enemy" });
/** Pictures in the large frame: a fight of many kinds shows its first few. */
const HERO_FOES = 3;
/** Below this many decided fights a rate would mislead: the count is shown instead. */
const RATE_MIN_FIGHTS = 5;

/**
 * @typedef {{ label: string, foes: ReadonlyArray<{ id: string, label: string, src: string|null, width: number, height: number }> }} FightArt
 */

/** @param {string} setting @param {Readonly<Record<string, string>>} labels @param {string} current @param {string} name what the group switches */
function chips(setting, labels, current, name) {
  return `
      <div class="v-sc-chips" role="group" aria-label="${esc(name)}">
        ${Object.entries(labels)
          .map(([value, label]) => `<button class="v-sc-chip" type="button" data-ov-set="${setting}" data-value="${value}" aria-pressed="${value === current}">${esc(label)}</button>`)
          .join("")}
      </div>`;
}

/** One enemy's picture, never drawn larger than its file (overview-foes.css). @param {FightArt["foes"][number]} foe @param {string} cls */
function foeImg(foe, cls) {
  if (!foe.src) return "";
  return `<img class="${cls}" src="${esc(foe.src)}" alt="" width="${foe.width}" height="${foe.height}" style="--w:${foe.width};--h:${foe.height}" loading="lazy" decoding="async" draggable="false">`;
}

/** A fight's enemies, each kind once. @param {FightArt} art */
function distinctFoes(art) {
  const seen = new Set();
  return art.foes.filter((foe) => foe.src && !seen.has(foe.id) && seen.add(foe.id));
}

/** Wider than this, an enemy shown whole in a small tile is a sliver: the tile shows its front instead. */
const WIDE_ART = 1.45;

/** The small picture beside a row. @param {FightArt} art */
function portrait(art) {
  const [first] = distinctFoes(art);
  if (!first) return '<span class="v-foe-orb"><span class="v-foe-none" aria-hidden="true">?</span></span>';
  const isWide = first.height > 0 && first.width / first.height > WIDE_ART;
  return `<span class="v-foe-orb">${foeImg(first, isWide ? "v-foe-face is-wide" : "v-foe-face")}</span>`;
}

/** "Boss, Act 2" @param {{ type: string, act: number }} row */
function kindText(row) {
  return [TYPE_WORDS[row.type] || "", row.act > 0 ? `Act ${row.act}` : ""].filter(Boolean).join(", ");
}

// ---- Nemesis ----------------------------------------------------------------------

/**
 * @param {any} ctx  OverviewContext @param {Readonly<Record<string, string>>} settings
 */
function nemesisView(ctx, settings) {
  const model = nemesisModel(ctx.runs, settings.view);
  return { ...model, rows: model.rows.map((row) => ({ ...row, art: /** @type {FightArt} */ (ctx.h.fight(row.fight)) })) };
}

/** What the hover panel says about one fight. @param {any} row */
function foePeek(row) {
  return {
    title: row.art.label,
    sub: kindText(row),
    icon: distinctFoes(row.art)[0]?.src ?? "",
    rows: [
      { label: "Ended", value: plural(row.fatal, "climb") },
      ...(row.met > 0 ? [{ label: "Met", value: plural(row.met, "time") }, { label: "Beaten", value: plural(row.beaten, "time") }] : []),
      ...(row.avgDamage !== null ? [{ label: "HP lost", value: `${fixed(row.avgDamage, 0)} a fight` }] : []),
    ],
  };
}

/** @param {any} row @param {"kills"|"hp"} view */
const measure = (row, view) => (view === "hp" ? row.avgDamage : row.fatal);

/** @param {any} row @param {number} index @param {any} model @param {string} key the widget's own key */
function nemesisRow(row, index, model, key) {
  const top = measure(model.rows[0], model.view) || 1;
  const value = measure(row, model.view);
  const said = model.view === "hp" ? `${fixed(value, 0)} HP lost a fight` : `ended ${plural(row.fatal, "climb")}`;
  return `
          <li>
            <button class="v-nem-row${index === 0 ? " is-top" : ""}" type="button" data-peek="${esc(notePeek(`${key}:foe:${index}`, foePeek(row)))}" aria-label="${esc(`${row.art.label}, ${said}`)}">
              ${portrait(row.art)}
              <span class="v-nem-name">${esc(row.art.label)}</span>
              <span class="v-nem-kind">${esc(kindText(row))}</span>
              <span class="v-meter"><i class="v-meter-fill" style="--p:${(value / top).toFixed(4)};--i:${index}"></i></span>
              <b class="v-nem-num">${fixed(value, 0)}</b>
            </button>
          </li>`;
}

/** The sentence under the title. @param {any} model */
function nemesisInsight(model) {
  const top = model.rows[0];
  const name = `<b>${esc(top.art.label)}</b>`;
  if (model.view === "hp") return `${name} costs you <b>${fixed(top.avgDamage, 0)} HP</b> a fight, across ${plural(top.damageFights, "fight")}.`;
  const past = top.met > 0 ? ` You have beaten it ${plural(top.beaten, "time")}.` : "";
  return `${name} has ended <b>${top.fatal}</b> of your ${plural(model.deaths, "defeat")}.${past}`;
}

/** @param {any} model */
function nemesisEmpty(model) {
  if (model.view === "hp") return `Needs ${HP_MIN_FIGHTS} fights against the same enemy, from runs read out of your save folder.`;
  return "No climb has ended in a fight yet. When one does, the enemy shows up here.";
}

/** @param {ReturnType<typeof nemesisView>} model @param {{ order: number, key: string }} options */
function nemesisHtml(model, { order, key }) {
  const head = (title) => `
      <header class="v-sc-head">
        <div><p class="v-eyebrow">Nemesis</p><h3 class="v-sc-title">${title}</h3></div>
        ${chips("view", VIEWS, model.view, "Rank enemies by")}
      </header>`;
  if (model.rows.length === 0) {
    return `<section class="v-panel v-nem" data-reveal style="--r:${order}">${head("Nothing yet")}<p class="v-widget-needs">${esc(nemesisEmpty(model))}</p></section>`;
  }
  const top = model.rows[0];
  const hero = distinctFoes(top.art).slice(0, HERO_FOES);
  const lastRun = model.view === "kills" && top.runIds[0]
    ? `<button class="v-btn v-nem-open" type="button" data-action="open-run" data-run-id="${esc(top.runIds[0])}">See the last climb it ended</button>`
    : "";
  return `
    <section class="v-panel v-nem" data-reveal style="--r:${order}" aria-label="${model.view === "hp" ? "The enemies that cost you the most HP" : "The enemies that end your climbs"}">
      ${head(esc(top.art.label))}
      <div class="v-nem-body">
        <div class="v-nem-lead">
          <figure class="v-nem-hero">
            <div class="v-nem-arena">${hero.map((foe) => foeImg(foe, "v-nem-art")).join("") || '<span class="v-foe-none is-large" aria-hidden="true">?</span>'}</div>
            <figcaption class="v-nem-stamp"><b>${fixed(measure(top, model.view), 0)}</b> ${model.view === "hp" ? "HP a fight" : top.fatal === 1 ? "climb ended" : "climbs ended"}</figcaption>
          </figure>
          ${lastRun}
        </div>
        <div class="v-nem-side">
          <p class="v-sc-insight">${nemesisInsight(model)}</p>
          <p class="v-nem-cap">${model.view === "hp" ? "HP lost per fight" : "Climbs ended"}</p>
          <ol class="v-nem-list">${model.rows.map((row, index) => nemesisRow(row, index, model, key)).join("")}</ol>
        </div>
      </div>
    </section>`;
}

// ---- Boss record --------------------------------------------------------------------

/** @param {any} ctx @param {Readonly<Record<string, string>>} settings */
function bossView(ctx, settings) {
  const model = bossModel(ctx.runs, settings.kind);
  return { ...model, rows: model.rows.map((row) => ({ ...row, art: /** @type {FightArt} */ (ctx.h.fight(row.fight)) })) };
}

/** @param {any} row @param {string} kind */
function bossPeek(row, kind) {
  return {
    title: row.art.label,
    sub: kindText({ type: kind, act: row.act }),
    icon: distinctFoes(row.art)[0]?.src ?? "",
    rows: [
      { label: "Fights", value: String(row.met) },
      { label: "Beaten", value: plural(row.beaten, "time") },
      { label: "Ended your climb", value: plural(row.fatal, "time") },
      ...(row.avgDamage !== null ? [{ label: "HP lost", value: `${fixed(row.avgDamage, 0)} a fight` }] : []),
      ...(row.avgTurns !== null ? [{ label: "Turns", value: `${fixed(row.avgTurns)} a fight` }] : []),
    ],
  };
}

/** @param {any} row @param {string} peekKey @param {string} kind */
function bossRow(row, peekKey, kind) {
  const decided = row.beaten + row.fatal;
  const rate = decided >= RATE_MIN_FIGHTS ? `${fixed(row.beatRate * 100, 0)}<small>%</small>` : `${row.beaten}<small> of ${decided}</small>`;
  return `
            <li>
              <button class="v-boss-row" type="button" data-peek="${esc(notePeek(peekKey, bossPeek(row, kind)))}" aria-label="${esc(`${row.art.label}, beaten ${row.beaten} of ${decided} fights`)}">
                ${portrait(row.art)}
                <span class="v-boss-name">${esc(row.art.label)}</span>
                <span class="v-boss-n">${row.beaten} of ${decided} beaten</span>
                <span class="v-wl-bar v-boss-bar" aria-hidden="true"><i class="is-win" style="flex-grow:${row.beaten}"></i><i class="is-loss" style="flex-grow:${row.fatal}"></i></span>
                <b class="v-boss-rate">${rate}</b>
              </button>
            </li>`;
}

/** @param {ReturnType<typeof bossView>} model @param {{ order: number, key: string }} options */
function bossHtml(model, { order, key }) {
  const head = `
      <header class="v-sc-head">
        <div><p class="v-eyebrow">Boss record</p><h3 class="v-sc-title">${model.kind === "elite" ? "You against the elites" : "You against the bosses"}</h3></div>
        ${chips("kind", KINDS, model.kind, "Show")}
      </header>`;
  if (model.rows.length === 0) {
    const what = model.kind === "elite" ? "an elite" : "a boss";
    return `<section class="v-panel v-boss" data-reveal style="--r:${order}">${head}<p class="v-widget-needs">Shows up once you have fought ${what}, from runs read out of your save folder.</p></section>`;
  }
  const acts = [...new Set(model.rows.map((row) => row.act))];
  const groups = acts
    .map((act) => `
        <section class="v-boss-act">
          <h4 class="v-boss-act-name">${act > 0 ? `Act ${act}` : "Other"}</h4>
          <ul class="v-boss-list">${model.rows.map((row, index) => (row.act === act ? bossRow(row, `${key}:boss:${index}`, model.kind) : "")).join("")}</ul>
        </section>`)
    .join("");
  return `
    <section class="v-panel v-boss" data-reveal style="--r:${order}" aria-label="Your record against ${model.kind === "elite" ? "elites" : "bosses"}">
      ${head}
      <div class="v-boss-acts">${groups}</div>
      <p class="v-sc-note">Green is fights you won, red is fights that ended the climb. Fights you quit are left out.</p>
    </section>`;
}

export const FOE_WIDGETS = Object.freeze([
  {
    id: "nemesis",
    title: "Nemesis",
    blurb: "The enemy that ends your climbs most, in the game's own art, and the ones that cost you the most HP.",
    category: "enemies",
    sizes: ["M", "L", "W"],
    defaultSize: "L",
    reveals: true,
    needs: "One climb that ended in a fight",
    settings: { view: { type: "choice", options: Object.keys(VIEWS), default: "kills" } },
    settingLabels: { view: { label: "Rank by", options: VIEWS } },
    model: (ctx, settings) => nemesisView(ctx, settings),
    html: (model, options) => nemesisHtml(model, options),
  },
  {
    id: "bosses",
    title: "Boss record",
    blurb: "Your wins and losses against every boss you have met, act by act. Switch to elites.",
    category: "enemies",
    sizes: ["M", "L", "W"],
    defaultSize: "L",
    reveals: true,
    needs: "A boss fight",
    settings: { kind: { type: "choice", options: Object.keys(KINDS), default: "boss" } },
    settingLabels: { kind: { label: "Show", options: KINDS } },
    model: (ctx, settings) => bossView(ctx, settings),
    html: (model, options) => bossHtml(model, options),
  },
]);
