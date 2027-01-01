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

import { floorEntry } from "./run-floor-model.js?v=13";
import { readRunLog } from "./run-log.js?v=24";
import { historyFromLine } from "./run-log-line.js?v=7";

/**
 * @typedef {{ label: string, src: string|null }} Named
 * @typedef {import("./run-floor-model.js?v=13").Foe} Foe
 * @typedef {import("./run-floor-model.js?v=13").FloorEntry} FloorEntry
 * @typedef {import("./run-floor-model.js?v=13").FloorNode} FloorNode
 * @typedef {{ card(id: string): string, cardArt(id: string, build: number): { src: string|null, large: string|null },
 *             isBasic(id: string): boolean, relic(id: string): Named & { sub?: string, say?: string }, potion(id: string): Named,
 *             enchant(id: string): Named|null, foe(id: string): Foe, foesIn(fight: string): readonly string[] }} Names
 * @typedef {{ label: string, value: string, items?: Named[], tone?: "good"|"bad" }} Row
 * @typedef {{ label: string, src: string|null, large: string|null, id: string, level: number, build: number, isUpgraded: boolean, isBasic: boolean, key: string,
 *             enchant: Named|null, rows: Row[], line: string, count?: number, sub?: string }} CardEntry
 * @typedef {CardEntry & { count: number, leftOn: string, became: string, aside: Row[] }} LostEntry copies that left the same way: on which floors,
 *   what they turned into, and what the page does not say beside them
 * @typedef {{ title: string, icon: string|null, sub: string, say: string, rows: Row[] }} ItemEntry
 * @typedef {{ hasHistory: boolean, deck: CardEntry[], stacks: CardEntry[], lost: CardEntry[], lostStacks: LostEntry[], floors: FloorEntry[],
 *             relics: ItemEntry[], belt: Array<ItemEntry|null>|null, actNames: string[],
 *             end: { hp: number|null, maxHp: number|null, gold: number } | null }} RunPage
 */

const SMALL_WORDS = new Set(["a", "an", "and", "in", "of", "on", "the", "to"]);
/** Names the save spells without their apostrophe or hyphen. */
const SPELLINGS = Object.freeze({
  souls_power: "Soul's Power",
  tezcataras_ember: "Tezcatara's Ember",
  gamblers_brew: "Gambler's Brew",
  soldiers_stew: "Soldier's Stew",
  neows_fury: "Neow's Fury",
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

/** @param {{ id: string, level: number }} card */
const savedId = (card) => (card.level > 0 ? `${card.id}+${card.level}` : card.id);
/** @param {string} label @param {number} level */
const withLevel = (label, level) => (level > 1 ? `${label}+${level}` : level === 1 ? `${label}+` : label);

/** @param {{ id: string, level: number, build?: number, enchantment?: { id: string }|null }} card @param {Names} names */
function face(card, names) {
  const build = card.build ?? 0;
  const art = names.cardArt(savedId(card), build);
  return {
    label: withLevel(names.card(card.id), card.level),
    src: art.src,
    large: art.large,
    id: card.id,
    level: card.level,
    build,
    isUpgraded: card.level > 0,
    isBasic: names.isBasic(card.id),
    enchant: card.enchantment ? names.enchant(card.enchantment.id) : null,
    key: build ? `${savedId(card)}#${build}` : savedId(card),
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

/** @param {import("./run-log.js?v=24").DeckCard} card @param {Names} names @returns {Row[]} */
function deckRows(card, names) {
  /** What happened to it since, each with its floor. @type {Array<{ on: number, row: Row }>} */
  const since = [];
  if (card.level > 0 && card.upgradedOn.length > 0) since.push({ on: card.upgradedOn[0], row: { label: "Upgraded", value: onFloors(card.upgradedOn) } });
  else if (card.level > 0 && card.cameUpgraded) since.push({ on: 0, row: { label: "Upgraded", value: "When you got it" } });
  if (card.enchantment) {
    const { id, floor } = card.enchantment;
    since.push({ on: floor ?? Infinity, row: { label: "Enchanted", value: floor ? `${nameFromId(id)}, floor ${floor}` : nameFromId(id) } });
  }
  return [...originRows(card, names), ...since.sort((a, b) => a.on - b.on).map(({ row }) => row)];
}

/** @param {import("./run-log.js?v=24").LostCard} card @param {Names} names @returns {Row[]} */
function lostRows(card, names) {
  return [...originRows(card, names), { label: becameOf(card, names) || "Removed", value: `Floor ${card.lostOn}` }];
}

/** What a lost card turned into, "" when it was removed. @param {import("./run-log.js?v=24").LostCard} card @param {Names} names */
const becameOf = (card, names) => (card.how === "transformed" ? (card.into ? `Became ${names.card(card.into)}` : "Transformed") : "");

/**
 * Lost copies that went the same way as one entry, in the order they left.
 * @param {ReadonlyArray<{ card: import("./run-log.js?v=24").LostCard, entry: CardEntry }>} lost @param {Names} names @returns {LostEntry[]}
 */
function lostStacked(lost, names) {
  const groups = new Map();
  for (const one of lost) {
    const key = `${one.entry.key}|${becameOf(one.card, names)}`;
    groups.set(key, [...(groups.get(key) ?? []), one]);
  }
  return [...groups.values()]
    .map((group) => {
      const copies = group.map(({ entry }) => entry);
      const origins = group.map(({ card, entry }) => {
        const rows = originRows(card, names);
        return { ...entry, rows, line: lineOf(rows) };
      });
      const floors = [...new Set(group.map(({ card }) => card.lostOn))].sort((a, b) => a - b);
      const leftOn = `Floor${floors.length > 1 ? "s" : ""} ${floors.join(", ")}`;
      const became = becameOf(group[0].card, names);
      const aside = pileRows(origins);
      return {
        floors,
        stack: {
          ...copies[0], count: copies.length, line: copies.length > 1 ? "" : copies[0].line,
          rows: [...aside, { label: became || "Removed", value: leftOn }],
          leftOn, became, aside,
        },
      };
    })
    .sort((a, b) => a.floors[0] - b.floors[0])
    .map(({ stack }) => stack);
}

/** @param {string} text "bash+1" @param {Names} names @returns {CardEntry} */
function cardFromText(text, names) {
  const [id, level] = text.split("+");
  return { ...face({ id, level: level === undefined ? 0 : Number(level) || 1 }, names), rows: [], line: "" };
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
    return { ...face({ id, level }, names), rows, line: lineOf(rows) };
  });
}

/** What a pile of copies says: once when they agree, copy by copy when they do not. @param {CardEntry[]} copies @returns {Row[]} */
export function pileRows(copies) {
  const lines = copies.map((copy) => copy.line);
  if (new Set(lines).size <= 1) return copies[0].rows;
  return [...lines.filter(Boolean).reduce((m, line) => m.set(line, (m.get(line) ?? 0) + 1), new Map())]
    .map(([line, n]) => ({ label: n > 1 ? `${n} copies` : "1 copy", value: line }));
}

/** Copies of one card as a pile, basics last. @param {CardEntry[]} deck @returns {CardEntry[]} */
function stacked(deck) {
  const piles = new Map();
  for (const card of deck) piles.set(card.key, [...(piles.get(card.key) ?? []), card]);
  return [...piles.values()]
    .map((copies, order) => ({ copies, order }))
    .sort((a, b) => Number(a.copies[0].isBasic) - Number(b.copies[0].isBasic) || a.order - b.order)
    .map(({ copies }) => (copies.length === 1
      ? { ...copies[0], count: 1 }
      : { ...copies[0], enchant: copies.find((copy) => copy.enchant)?.enchant ?? null, count: copies.length, rows: pileRows(copies), line: "" }));
}

/** Each relic, with the floor it came from where one floor says so. @param {any} run @param {import("./run-log.js?v=24").FloorLog[]} floors @param {Names} names @returns {ItemEntry[]} */
function relicEntries(run, floors, names) {
  const gains = floors.flatMap((floor, i) => floor.relics.map((id) => ({ id, on: i + 1 })));
  return (Array.isArray(run?.relics) ? run.relics : []).map((raw) => {
    const id = String(raw);
    const { label, src, sub = "", say = "" } = names.relic(id);
    const from = gains.filter((gain) => gain.id === id.toLowerCase());
    return { title: label, icon: src, sub, say, rows: from.length === 1 ? [{ label: "Picked up", value: onFloors([from[0].on]) }] : [] };
  });
}

/** @param {Array<string|null>|null|undefined} belt @param {Names} names @returns {Array<ItemEntry|null>|null} */
function beltEntries(belt, names) {
  if (!belt) return null;
  return belt.map((id) => {
    if (id === null) return null;
    const { label, src } = names.potion(id);
    return { title: label, icon: src, sub: "Potion left in the belt", say: "", rows: [] };
  });
}

/** @param {RunPage} page @param {number} floor @returns {FloorEntry|undefined} */
export const floorOf = (page, floor) => page.floors.find((entry) => entry.floor === floor);

/** The card choices no room on the path can show, as in a run whose path was not read. @template {{ floor: number }} T @param {RunPage} page @param {ReadonlyArray<T>} picks @returns {T[]} */
export const picksOffPath = (page, picks) => picks.filter((pick) => !floorOf(page, pick.floor));

/**
 * What one thing on the page has to say.
 * @param {RunPage} page
 * @param {string} key "card:3", "pile:0", "lost:1", "relic:4", "belt:0", and on a floor "took:12:0", "item:12:1"
 * @returns {CardEntry|ItemEntry|null|undefined}
 */
export function pageEntry(page, key) {
  const [kind, at, i] = key.split(":");
  const n = Number(at);
  if (kind === "took") return floorOf(page, n)?.cards[Number(i)];
  if (kind === "item") return floorOf(page, n)?.items[Number(i)];
  return ({ card: page.deck, pile: page.stacks, lost: page.lostStacks, relic: page.relics, belt: page.belt })[kind]?.[n];
}

/**
 * @param {any} run a loaded run
 * @param {Names} names
 * @param {FloorNode[]} nodes every room on the path, in order
 * @returns {RunPage}
 */
export function runPage(run, names, nodes = []) {
  // A device that read the save has the history; the Steam copy has it as one line.
  const history = readRunLog(run?.log) ?? historyFromLine(run?.history);
  const deck = history
    ? history.deck.map((card) => {
      const rows = deckRows(card, names);
      return { ...face(card, names), rows, line: lineOf(rows) };
    })
    : plainDeck(run, names);
  const lost = (history?.lost ?? []).map((card) => {
    const rows = lostRows(card, names);
    return { card, entry: { ...face(card, names), rows, line: lineOf(rows) } };
  });
  const picks = Array.isArray(run?.cardPicks) ? run.cardPicks : [];
  const logs = history?.floors ?? [];
  // A very long history can be cut before the run's last floor (lib/run-log-line.js): how the climber ended is then not known.
  const last = logs.length >= nodes.length ? logs[logs.length - 1] : undefined;
  const endedOn = run?.won === true ? 0 : nodes[nodes.length - 1]?.floor ?? 0;
  const card = (id) => cardFromText(id, names);
  const floors = nodes.map((node) => floorEntry(node, logs[node.floor - 1], picks.filter((p) => p?.floor === node.floor), {
    names, card, nameFromId, killer: node.floor === endedOn && run?.killedBy ? String(run.killedBy).toLowerCase() : null,
  }));
  return {
    hasHistory: history !== null,
    deck,
    stacks: stacked(deck),
    lost: lost.map(({ entry }) => entry),
    lostStacks: lostStacked(lost, names),
    floors,
    relics: relicEntries(run, logs, names),
    belt: beltEntries(history?.belt, names),
    actNames: history?.acts ?? [],
    end: last && last.maxHp !== null ? { hp: last.hp, maxHp: last.maxHp, gold: last.gold } : null,
  };
}
