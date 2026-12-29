// run-page-model.js
// =========================================================================
// What the run page says about each card and each floor: "Picked up, floor
// 12", "Upgraded, floor 17", "HP 60 / 80 (−8)". Built from the run's history
// (lib/run-log.js) where the device has it, and from the card choices alone
// where it does not (a phone reading the Steam copy); it then says less, and
// never guesses.
//
// Names and pictures come in through `names`, so this has no DOM and no asset
// tables. Both looks draw the result with lib/run-page-view.js.
// Checked by Web/scripts/verify-run-page.mjs.
// =========================================================================

import { readRunLog } from "./run-log.js?v=14";

/**
 * @typedef {{ label: string, src: string|null }} Named
 * @typedef {{ card(id: string): string, cardArt(id: string): { src: string|null, large: string|null },
 *             isBasic(id: string): boolean, relic(id: string): Named, potion(id: string): Named, foe(id: string): string }} Names
 * @typedef {{ label: string, value: string, items?: Named[], tone?: "good"|"bad" }} Row
 * @typedef {{ label: string, src: string|null, large: string|null, isUpgraded: boolean, isBasic: boolean, key: string,
 *             tag: string, rows: Row[], line: string, count?: number }} CardEntry
 * @typedef {{ floor: number, title: string, sub: string, rows: Row[] }} FloorEntry
 * @typedef {{ hasHistory: boolean, deck: CardEntry[], stacks: CardEntry[], lost: CardEntry[], floors: FloorEntry[],
 *             end: { hp: number|null, maxHp: number|null, gold: number } | null }} RunPage
 */

const MINUS = "\u2212";
const SMALL_WORDS = new Set(["a", "an", "and", "in", "of", "on", "the", "to"]);
/** Names the save spells without their apostrophe or hyphen. */
const SPELLINGS = Object.freeze({
  souls_power: "Soul's Power",
  tezcataras_ember: "Tezcatara's Ember",
  gamblers_brew: "Gambler's Brew",
  soldiers_stew: "Soldier's Stew",
  neows_fury: "Neow's Fury",
});
const REST_WORDS = Object.freeze({
  heal: "Rested", smith: "Smithed", dig: "Dug", lift: "Lifted", hatch: "Hatched an egg", kindle: "Kindled",
  cook: "Cooked", evolve: "Evolved", restore: "Restored", mend: "Mended a friend", recall: "Recalled", toke: "Smoked",
});

/** "souls_power" -> "Soul's Power" @param {string} id */
export function nameFromId(id) {
  if (SPELLINGS[id]) return SPELLINGS[id];
  return id.split(/[_\s]+/).filter(Boolean)
    .map((word, i) => (i > 0 && SMALL_WORDS.has(word) ? word : word[0].toUpperCase() + word.slice(1)))
    .join(" ");
}

/** @param {number[]} floors "floor 12", "floors 12 and 20" */
function onFloors(floors) {
  if (floors.length === 1) return `Floor ${floors[0]}`;
  return `Floors ${floors.slice(0, -1).join(", ")} and ${floors[floors.length - 1]}`;
}

/** Repeats are said once: ["Strike", "Strike"] -> "Strike ×2". @param {string[]} labels */
function tally(labels) {
  const counts = new Map();
  for (const label of labels) counts.set(label, (counts.get(label) ?? 0) + 1);
  return [...counts].map(([label, n]) => (n > 1 ? `${label} ×${n}` : label)).join(", ");
}

/** @param {{ id: string, level: number }} card */
const savedId = (card) => (card.level > 0 ? `${card.id}+${card.level}` : card.id);
/** @param {string} label @param {number} level */
const withLevel = (label, level) => (level > 1 ? `${label}+${level}` : level === 1 ? `${label}+` : label);

/** @param {{ id: string, level: number }} card @param {Names} names */
function face(card, names) {
  const art = names.cardArt(savedId(card));
  return {
    label: withLevel(names.card(card.id), card.level),
    src: art.src,
    large: art.large,
    isUpgraded: card.level > 0,
    isBasic: names.isBasic(card.id),
    key: savedId(card),
  };
}

/** The rows as one line, for a pile or a screen reader. @param {Row[]} rows */
function lineOf(rows) {
  return rows.map((row, i) => (i === 0 && row.label === "Picked up" ? row.value : `${row.label.toLowerCase()} ${lower(row.value)}`)).join(" · ");
}
const lower = (text) => (/^(Floors?|Starting)\b/.test(text) ? text[0].toLowerCase() + text.slice(1) : text);

/** How a card came into the deck; nothing when the save does not say. @param {{ floor: number|null, isStarter: boolean, from?: string|null }} card @param {Names} names @returns {Row[]} */
function originRows(card, names) {
  if (card.isStarter) return [{ label: "Picked up", value: "Starting deck" }];
  if (card.floor === null) return [];
  if (card.from) return [{ label: `Was ${names.card(card.from)}`, value: `until floor ${card.floor}` }];
  return [{ label: "Picked up", value: `Floor ${card.floor}` }];
}

/** @param {import("./run-log.js?v=14").DeckCard} card @param {Names} names @returns {Row[]} */
function deckRows(card, names) {
  const rows = originRows(card, names);
  if (card.level > 0) {
    if (card.upgradedOn.length > 0) rows.push({ label: "Upgraded", value: onFloors(card.upgradedOn) });
    else if (card.cameUpgraded) rows.push({ label: "Upgraded", value: "When you got it" });
  }
  if (card.enchantment) {
    const { id, floor } = card.enchantment;
    rows.push({ label: "Enchanted", value: floor ? `${nameFromId(id)}, floor ${floor}` : nameFromId(id) });
  }
  return rows;
}

/** @param {import("./run-log.js?v=14").LostCard} card @param {Names} names @returns {Row[]} */
function lostRows(card, names) {
  const end = card.how === "transformed"
    ? { label: card.into ? `Became ${names.card(card.into)}` : "Transformed", value: `Floor ${card.lostOn}` }
    : { label: "Removed", value: `Floor ${card.lostOn}` };
  return [...originRows(card, names), end];
}

/** A deck read without a history: only the choices say when a card was taken. @param {any} run @param {Names} names @returns {CardEntry[]} */
function plainDeck(run, names) {
  const picks = Array.isArray(run?.cardPicks) ? run.cardPicks : [];
  const base = (id) => String(id ?? "").replace(/\+\d*$/, "");
  return (Array.isArray(run?.deckAtEnd) ? run.deckAtEnd : []).map((raw) => {
    const saved = String(raw);
    const id = base(saved);
    const level = saved.includes("+") ? Number(saved.split("+")[1]) || 1 : 0;
    const floors = [...new Set(picks.filter((p) => p?.picked && base(p.picked) === id && Number.isFinite(p.floor)).map((p) => p.floor))];
    const rows = floors.length > 0 ? [{ label: "Chosen", value: onFloors(floors) }] : [];
    return { ...face({ id, level }, names), tag: "", rows, line: lineOf(rows) };
  });
}

/** Copies of one card as a pile, basics last. @param {CardEntry[]} deck @returns {CardEntry[]} */
function stacked(deck) {
  const piles = new Map();
  for (const card of deck) piles.set(card.key, [...(piles.get(card.key) ?? []), card]);
  return [...piles.values()]
    .map((copies, order) => ({ copies, order }))
    .sort((a, b) => Number(a.copies[0].isBasic) - Number(b.copies[0].isBasic) || a.order - b.order)
    .map(({ copies }) => {
      if (copies.length === 1) return { ...copies[0], count: 1 };
      const lines = copies.map((copy) => copy.line).filter(Boolean);
      const isSame = new Set(lines).size <= 1;
      const rows = isSame ? copies[0].rows : [...lines.reduce((m, line) => m.set(line, (m.get(line) ?? 0) + 1), new Map())]
        .map(([line, n]) => ({ label: n > 1 ? `${n} copies` : "1 copy", value: line }));
      return { ...copies[0], count: copies.length, tag: "", rows, line: "" };
    });
}

/** "+7, −3" @param {number} up @param {number} down */
function change(up, down) {
  return [up > 0 ? `+${up}` : "", down > 0 ? `${MINUS}${down}` : ""].filter(Boolean).join(", ");
}

const FIGHT = /_(normal|elite|boss|weak|strong)$/;

/**
 * Everything one floor did.
 * @param {{ floor: number, typeLabel: string }} node @param {import("./run-log.js?v=14").FloorLog|undefined} log
 * @param {any[]} picks the card choices made there @param {Names} names @returns {FloorEntry}
 */
function floorEntry(node, log, picks, names) {
  /** @type {Row[]} */
  const rows = [];
  const add = (label, value, extra = {}) => { if (value) rows.push({ label, value, ...extra }); };
  const cards = (ids) => tally(ids.map((id) => names.card(id)));
  const named = (label, ids, read) => { if (ids.length) add(label, tally(ids.map((id) => read(id).label)), { items: ids.map(read) }); };
  if (log) {
    const foes = log.foes.filter((id) => FIGHT.test(id)).map((id) => names.foe(id.replace(FIGHT, "")));
    if (foes.length) add("Fight", [tally(foes), log.turns > 0 ? `${log.turns} turn${log.turns === 1 ? "" : "s"}` : ""].filter(Boolean).join(" · "));
    const events = log.foes.filter((id) => !FIGHT.test(id)).map(nameFromId).filter((name) => !node.typeLabel.includes(name));
    add("Event", events.join(", "));
    if (log.maxHp !== null) add("HP", [`${log.hp} / ${log.maxHp}`, wrap(change(log.healed, log.damage))].join(""), log.damage > 0 ? { tone: "bad" } : log.healed > 0 ? { tone: "good" } : {});
    add("Max HP", change(log.maxHpGained, log.maxHpLost));
    add("Gold", `${log.gold}${wrap(change(log.goldGained, log.goldSpent + log.goldLost))}`);
  }
  const taken = picks.filter((p) => p.picked).map((p) => String(p.picked));
  const gained = log && log.gained.length ? log.gained : taken;
  // Two rewards on one floor reach here as one choice, so a card can be in
  // both lists: whatever was taken was not passed on.
  const got = [...taken, ...(log ? log.gained : [])].map((id) => String(id).split("+")[0]);
  const passed = picks.flatMap((p) => (Array.isArray(p.offered) ? p.offered : [])).filter((id) => !got.includes(String(id).split("+")[0]));
  add("Cards", gained.length ? cards(gained) : picks.length ? "Skipped" : "");
  if (passed.length) add("Passed on", tally(passed.map((id) => plusName(String(id), names))));
  if (log) {
    add("Upgraded", cards(log.upgraded));
    add("Enchanted", log.enchanted.map(([card, enchant]) => `${names.card(card)} with ${nameFromId(enchant)}`).join(", "));
    add("Removed", cards(log.removed));
    add("Transformed", log.transformed.map(([from, to]) => `${names.card(from)} into ${names.card(to)}`).join(", "));
    named("Relics", log.relics, names.relic);
    named("Left behind", log.relicsSkipped, names.relic);
    named("Lost relic", log.relicsLost, names.relic);
    named("Potions", log.potions, names.potion);
    named("Used", log.potionsUsed, names.potion);
    add("Campfire", log.rest.map((id) => REST_WORDS[id] ?? nameFromId(id)).join(", "));
  }
  return { floor: node.floor, title: `Floor ${node.floor}`, sub: node.typeLabel, rows };
}
const wrap = (text) => (text ? ` (${text})` : "");
/** @param {string} id "bash+1" @param {Names} names */
function plusName(id, names) {
  const [base, level] = id.split("+");
  return withLevel(names.card(base), level === undefined ? 0 : Number(level) || 1);
}

/**
 * @param {any} run a loaded run
 * @param {Names} names
 * @param {Array<{ floor: number, typeLabel: string }>} nodes every room on the path, in order
 * @returns {RunPage}
 */
export function runPage(run, names, nodes = []) {
  const history = readRunLog(run?.log);
  const deck = history
    ? history.deck.map((card) => {
      const rows = deckRows(card, names);
      return { ...face(card, names), tag: card.isStarter ? "Start" : card.floor === null ? "" : `Floor ${card.floor}`, rows, line: lineOf(rows) };
    })
    : plainDeck(run, names);
  const lost = (history?.lost ?? []).map((card) => {
    const rows = lostRows(card, names);
    return { ...face(card, names), tag: `Lost floor ${card.lostOn}`, rows, line: lineOf(rows) };
  });
  const picks = Array.isArray(run?.cardPicks) ? run.cardPicks : [];
  const floors = nodes.map((node) => floorEntry(node, history?.floors[node.floor - 1], picks.filter((p) => p?.floor === node.floor), names));
  const last = history?.floors[history.floors.length - 1];
  return {
    hasHistory: history !== null,
    deck,
    stacks: stacked(deck),
    lost,
    floors,
    end: last && last.maxHp !== null ? { hp: last.hp, maxHp: last.maxHp, gold: last.gold } : null,
  };
}
