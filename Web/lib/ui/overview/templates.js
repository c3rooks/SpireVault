// Ready-made boards: a whole Overview in one press, to keep or to start from.
// Each is a list of widgets run through the same layout rules as a board the
// player built by hand, so a widget this game does not have simply drops out.
// Every row of every template adds up to the full width (the tests check).
// Checked by tests/overview/templates.test.mjs.

import { COLUMNS, columnPlan, createLayout } from "./layout.js?v=5";
import { DEFAULT_ENTRIES } from "./registry.js?v=34";

/** A template that would leave fewer widgets than this is not offered. */
const MIN_WIDGETS = 3;

/**
 * @typedef {{ id: string, name: string, blurb: string, entries: ReadonlyArray<import("./layout.js").Entry>, isCoop?: boolean }} Template
 *   isCoop: built around co-op, which only Slay the Spire 2 has
 */

/** @type {ReadonlyArray<Template>} */
export const TEMPLATES = Object.freeze([
  {
    id: "classic",
    name: "The classic",
    blurb: "The Overview everyone starts with: your hand, win rate, climbers, trends and top relics.",
    entries: DEFAULT_ENTRIES,
  },
  {
    id: "glance",
    name: "At a glance",
    blurb: "The big numbers on one screen: four stats, your last run and your recent form.",
    entries: [
      { id: "stat", size: "S", settings: { stat: "climbs" } },
      { id: "stat", size: "S", settings: { stat: "winRate" } },
      { id: "stat", size: "S", settings: { stat: "streak" } },
      { id: "stat", size: "S", settings: { stat: "hours" } },
      { id: "lastRun", size: "W" },
      { id: "winRate", size: "L" },
      { id: "trend", size: "L" },
    ],
  },
  {
    id: "deep",
    name: "Deep dive",
    blurb: "Where climbs end and why: your nemesis, the bosses, the gauntlet and the cards behind your wins.",
    entries: [
      { id: "nemesis", size: "L" },
      { id: "gauntlet", size: "L" },
      { id: "bosses", size: "W" },
      { id: "cards", size: "L" },
      { id: "relicImpact", size: "L" },
      { id: "floors", size: "L" },
      { id: "trend", size: "L" },
    ],
  },
  {
    id: "streak",
    name: "Streak hunter",
    blurb: "Goals, streaks, the ladder and your records, for chasing the next win.",
    entries: [
      { id: "goal", size: "M", settings: { goal: "streak", target: "3" } },
      { id: "goal", size: "M", settings: { goal: "roster" } },
      { id: "goal", size: "M", settings: { goal: "ascension", target: "10" } },
      { id: "ladder", size: "L" },
      { id: "streaks", size: "L" },
      { id: "calendar", size: "W" },
      { id: "trophies", size: "W" },
    ],
  },
  {
    id: "decks",
    name: "Deck builder",
    blurb: "How you draft: signature cards, picks that win, deck shape, skips and campfires.",
    entries: [
      { id: "signature", size: "W" },
      { id: "cards", size: "L" },
      { id: "relicImpact", size: "L" },
      { id: "decks", size: "M" },
      { id: "skips", size: "M" },
      { id: "campfires", size: "M" },
    ],
  },
  {
    id: "coop",
    name: "Co-op night",
    blurb: "Climbing alone against climbing together, and the nights you played with a party.",
    isCoop: true,
    entries: [
      { id: "coopSplit", size: "L" },
      { id: "winRate", size: "L" },
      { id: "calendar", size: "W", settings: { mode: "coop" } },
      { id: "characters", size: "L" },
      { id: "streaks", size: "L" },
    ],
  },
]);

/**
 * The board a template makes with the widgets this game has.
 * @param {Template} template @param {import("./layout.js").Catalog} catalog @param {number} now
 * @returns {import("./layout.js").Layout}
 */
export function templateLayout(template, catalog, now) {
  return createLayout(template.entries, catalog, now);
}

/**
 * The templates worth offering here.
 * @param {import("./layout.js").Catalog} catalog @param {boolean} isFirstGame
 * @returns {Template[]}
 */
export function usableTemplates(catalog, isFirstGame) {
  return TEMPLATES.filter((template) => !(template.isCoop && isFirstGame) && templateLayout(template, catalog, 0).items.length >= MIN_WIDGETS);
}

/**
 * A board as rows of cells, the way the grid flows them: what the small
 * picture on a template's card draws.
 * @param {import("./layout.js").Layout} layout @param {import("./layout.js").Catalog} catalog
 * @returns {Array<Array<{ id: string, span: number }>>}
 */
export function miniature(layout, catalog) {
  const plan = columnPlan(layout.items, catalog);
  /** @type {Array<Array<{ id: string, span: number }>>} */
  const rows = [];
  let used = COLUMNS;
  layout.items.forEach((item, index) => {
    const span = plan[index].span;
    if (used + span > COLUMNS) {
      rows.push([]);
      used = 0;
    }
    rows[rows.length - 1].push({ id: item.id, span });
    used += span;
  });
  return rows;
}
