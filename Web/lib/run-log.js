// run-log.js
// =========================================================================
// A run's history, as the game's own Run History screen tells it: the floor
// each card was picked up, upgraded and enchanted on, the cards that left the
// deck, and what every floor did to HP, gold, relics and potions.
//
// The save parser calls writeRunLog once per run; the run page calls
// readRunLog when a run is opened. In between it is one short JSON string on
// the run (`run.log`), because 800 runs of 30 floors as objects would double
// what IndexedDB copies on every save, and nothing but the run page reads it.
//
// The game writes a card's pickup floor on the card (`floor_added_to_deck`)
// but an upgrade only as a name on the floor it happened ("CARD.BASH" was
// upgraded here). With several copies of one card that can leave two answers.
// A floor is stated only when every reading of the save agrees on it.
//
// Pure and import-free: Web/scripts/verify-run-log.mjs loads it into Node.
// =========================================================================

const VERSION = 1;
/** Longest history text kept or accepted. A 50-floor run is about 5,000. */
export const MAX_LOG_CHARS = 24_000;
const MAX_CARDS = 256;
const MAX_FLOORS = 400;
const MAX_LIST = 48;
/** Slugs as they sit in the save, lower-cased; mods add ":" and spaces. */
const SLUG = /^[a-z0-9_:.' -]{1,64}$/;
/** Steps the upgrade matcher may take before it calls a card unsettled. */
const MATCH_BUDGET = 4_000;
/** A belt never holds more than this, and a run never has more acts. */
const MAX_BELT = 12;
const MAX_ACTS = 8;
/** Mad Science is what the player built: 1 to 9 (Web/assets/sts2/mad-science-v1). */
const MAX_BUILD = 9;
/** Written where a card's pickup floor is not known. */
const UNDATED = -1;

/** @param {unknown} raw @returns {string} "CARD.BASH" -> "bash", "" when unreadable */
function slug(raw) {
  if (typeof raw !== "string") return "";
  const dot = raw.indexOf(".");
  const text = (dot > 0 ? raw.slice(dot + 1) : raw).toLowerCase();
  return SLUG.test(text) ? text : "";
}

/** @param {unknown} list @returns {any[]} */
const listOf = (list) => (Array.isArray(list) ? list : []);
/** @param {unknown} n */
const whole = (n) => (Number.isFinite(n) ? Math.trunc(/** @type {number} */ (n)) : 0);
/** @param {any} entry a slug, or an object with an id */
const idOf = (entry) => slug(typeof entry === "string" ? entry : entry?.id);
/** @param {unknown} list */
const slugs = (list) => listOf(list).map(idOf).filter(Boolean).slice(0, MAX_LIST);
/** @param {any} raw a save's card */
const levelOf = (raw) => Math.max(0, whole(raw?.current_upgrade_level));
/** @param {any} raw a save's card @returns {number} what a Mad Science was built as, 0 for any other card */
const buildOf = (raw) => {
  const built = listOf(raw?.props?.ints).find((prop) => prop?.name === "TinkerTimeRider")?.value;
  return Number.isInteger(built) && built >= 1 && built <= MAX_BUILD ? built : 0;
};

// ---- writing: from one player's side of a save -------------------------------

/**
 * @typedef {{ id: string, floor: number, level: number, enchant: string, lostOn: number,
 *             build: number, how?: "r"|"t", into?: string, isStarter?: boolean, isUndated?: boolean, isPlainPickup?: boolean, up?: number[], came?: boolean, enchantOn?: number }} Copy
 */

/** @param {any} raw a save's card @param {number} fallbackFloor @returns {Copy|null} */
function copyOf(raw, fallbackFloor) {
  const id = idOf(raw);
  if (!id) return null;
  // null: the save does not say, and nothing in it settles the floor.
  const isUndated = raw?.floor_added_to_deck === null;
  const floor = Number.isFinite(raw?.floor_added_to_deck) ? Math.max(0, whole(raw.floor_added_to_deck)) : fallbackFloor;
  // false: it was not upgraded yet when it was picked up.
  const isPlainPickup = raw?.came_upgraded === false;
  return { id, floor, ...(isUndated ? { isUndated } : {}), ...(isPlainPickup ? { isPlainPickup } : {}), level: levelOf(raw), enchant: idOf(raw?.enchantment), build: buildOf(raw), lostOn: Infinity };
}

/** Cards on floor 1 that no floor 1 reward explains are the starting deck. @param {Copy[]} copies @param {any} firstFloor */
function withStarters(copies, firstFloor) {
  const gained = new Map();
  for (const id of slugs(firstFloor?.cards_gained)) gained.set(id, (gained.get(id) ?? 0) + 1);
  return copies.map((copy) => {
    if (copy.floor > 1 || copy.isUndated) return copy;
    if (copy.floor === 0) return { ...copy, isStarter: true };
    const left = gained.get(copy.id) ?? 0;
    if (left === 0) return { ...copy, isStarter: true };
    gained.set(copy.id, left - 1);
    return copy;
  });
}

/**
 * Which copy each upgrade went to, when only one reading fits. Every upgrade
 * goes to a copy that was in the deck on that floor and still has a level to
 * explain; copies picked up and lost together are interchangeable.
 * @param {Copy[]} copies every copy of one card @param {number[]} events floors, ascending
 * @returns {Copy[]}
 */
function withUpgrades(copies, events) {
  const upgraded = copies.filter((c) => c.level > 0);
  if (upgraded.length === 0) return copies;
  const fits = (copy, floor) => floor >= copy.floor && floor <= copy.lostOn;
  const usable = events.filter((floor) => upgraded.some((c) => fits(c, floor)));
  /** @type {Array<Array<number[]>>} */
  const readings = [];
  const taken = upgraded.map(() => /** @type {number[]} */ ([]));
  const twin = (a, b) => a.floor === b.floor && a.lostOn === b.lostOn && a.level === b.level;
  let steps = 0;
  const assign = (index) => {
    steps += 1;
    if (steps > MATCH_BUDGET) return;
    if (index === usable.length) { readings.push(taken.map((floors) => [...floors])); return; }
    let placed = false;
    upgraded.forEach((copy, i) => {
      if (!fits(copy, usable[index]) || taken[i].length >= copy.level) return;
      // Of twins, the first with the fewest upgrades takes the next one.
      if (upgraded.some((other, j) => j < i && twin(other, copy) && taken[j].length <= taken[i].length)) return;
      placed = true;
      taken[i].push(usable[index]);
      assign(index + 1);
      taken[i].pop();
    });
    // An upgrade no copy can hold went to a card the save no longer describes.
    if (!placed) assign(index + 1);
  };
  assign(0);
  const settled = steps <= MATCH_BUDGET ? readings : [];
  const said = upgraded.map((_, i) => {
    const first = settled[0]?.[i];
    return first && settled.every((reading) => String(reading[i]) === String(first)) ? first : null;
  });
  const marked = new Map(upgraded.map((copy, i) => [copy, said[i] ? { ...copy, up: said[i], came: said[i].length === 0 && !copy.isPlainPickup } : copy]));
  return copies.map((copy) => marked.get(copy) ?? copy);
}

/** @param {Copy[]} copies @param {Array<{ id: string, floor: number, enchant: string, on: number }>} events */
function withEnchantments(copies, events) {
  const left = [...events];
  return copies.map((copy) => {
    if (!copy.enchant) return copy;
    const at = left.findIndex((e) => e.id === copy.id && e.floor === copy.floor && e.enchant === copy.enchant);
    return at < 0 ? copy : { ...copy, enchantOn: left.splice(at, 1)[0].on };
  });
}

/** Drops empty fields: most floors only have HP and gold. @param {Record<string, unknown>} floor */
function sparse(floor) {
  return Object.fromEntries(Object.entries(floor).filter(([, v]) => (Array.isArray(v) ? v.length > 0 : Boolean(v))));
}

/** @param {any} point one map point @param {any} s the local player's stats there */
function floorToText(point, s) {
  const rooms = listOf(point?.rooms);
  const relicChoices = listOf(s?.relic_choices);
  const potionChoices = listOf(s?.potion_choices);
  const picked = (choices) => slugs(choices.filter((c) => c?.was_picked === true).map((c) => c.choice));
  return sparse({
    h: s && Number.isFinite(s.max_hp) ? [whole(s.current_hp), whole(s.max_hp)] : 0,
    g: whole(s?.current_gold),
    d: whole(s?.damage_taken),
    H: whole(s?.hp_healed),
    G: whole(s?.gold_gained),
    S: whole(s?.gold_spent),
    L: whole(s?.gold_lost) + whole(s?.gold_stolen),
    M: whole(s?.max_hp_gained),
    m: whole(s?.max_hp_lost),
    t: rooms.reduce((sum, room) => sum + whole(room?.turns_taken), 0),
    w: slugs(rooms.map((room) => room?.model_id)),
    n: slugs(rooms.flatMap((room) => listOf(room?.monster_ids))),
    c: slugs(s?.cards_gained),
    u: slugs(s?.upgraded_cards),
    x: slugs(s?.cards_removed),
    f: listOf(s?.cards_transformed).map((t) => [idOf(t?.original_card), idOf(t?.final_card)]).filter(([a, b]) => a && b).slice(0, MAX_LIST),
    e: listOf(s?.cards_enchanted).map((e) => [idOf(e?.card), slug(e?.enchantment)]).filter(([a, b]) => a && b).slice(0, MAX_LIST),
    r: [...new Set([...picked(relicChoices), ...slugs(s?.bought_relics)])],
    R: slugs(relicChoices.filter((c) => c?.was_picked === false).map((c) => c.choice)),
    Q: slugs(s?.relics_removed),
    p: [...new Set([...picked(potionChoices), ...slugs(s?.bought_potions)])],
    P: slugs(s?.potion_used),
    b: slugs(s?.rest_site_choices),
  });
}

/** @param {number[]} floors one number when there is one, to keep the text short */
const upgradesToText = (floors) => (floors.length === 1 ? floors[0] : floors);

/** Trailing empty fields are left off. @param {any[]} row */
function trimmed(row) {
  let end = row.length;
  while (end > 2 && !row[end - 1]) end -= 1;
  return row.slice(0, end);
}

/** The belt as it was when the run ended, slot by slot, 0 for an empty one. @param {{ slots: unknown, potions: unknown }} belt */
function beltToText({ slots, potions }) {
  const held = listOf(potions).map((p) => ({ id: idOf(p), slot: whole(p?.slot_index) })).filter((p) => p.id && p.slot >= 0 && p.slot < MAX_BELT);
  const size = Math.min(MAX_BELT, Math.max(whole(slots), ...held.map((p) => p.slot + 1), 0));
  return Array.from({ length: size }, (_, i) => held.find((p) => p.slot === i)?.id ?? 0);
}

/**
 * One player's side of a save as the text kept on the run.
 * @param {{ deck: unknown, points: any[], statsOf: (point: any) => any, isInOrder?: boolean, belt?: { slots: unknown, potions: unknown }, acts?: unknown }} side
 *   the final deck, every map point visited in order, and the local player's row on one;
 *   isInOrder when the save already lists the deck as it was picked up;
 *   belt and acts when the save tells them
 * @returns {string | undefined} undefined when the save has nothing to tell
 */
export function writeRunLog({ deck, points, statsOf, isInOrder = false, belt, acts }) {
  const rows = points.map((point) => statsOf(point));
  const kept = listOf(deck).map((raw) => copyOf(raw, 0)).filter((c) => c !== null);
  /** @type {Copy[]} */
  const lost = [];
  const upgrades = new Map();
  const enchantments = [];
  const cameFrom = [];
  rows.forEach((s, i) => {
    const on = i + 1;
    for (const id of slugs(s?.upgraded_cards)) upgrades.set(id, [...(upgrades.get(id) ?? []), on]);
    for (const raw of listOf(s?.cards_removed)) {
      const copy = copyOf(raw, 0);
      if (copy) lost.push({ ...copy, lostOn: on, how: "r" });
    }
    for (const t of listOf(s?.cards_transformed)) {
      const copy = copyOf(t?.original_card, 0);
      const into = idOf(t?.final_card);
      if (!copy) continue;
      lost.push({ ...copy, lostOn: on, how: "t", into });
      if (into) cameFrom.push({ id: into, floor: on, from: copy.id });
    }
    for (const e of listOf(s?.cards_enchanted)) {
      const copy = copyOf(e?.card, 0);
      const enchant = slug(e?.enchantment);
      if (copy && enchant) enchantments.push({ id: copy.id, floor: copy.floor, enchant, on });
    }
  });
  if (kept.length === 0 && lost.length === 0 && rows.length === 0) return undefined;

  const all = withEnchantments(withStarters([...kept, ...lost], rows[0]), enchantments);
  const dated = new Map();
  for (const id of new Set(all.map((c) => c.id))) {
    const group = all.filter((c) => c.id === id);
    withUpgrades(group, upgrades.get(id) ?? []).forEach((copy, i) => dated.set(group[i], copy));
  }
  const copies = all.map((copy) => dated.get(copy) ?? copy);
  const floorText = (copy) => (copy.isUndated ? UNDATED : copy.isStarter ? 0 : copy.floor);
  const nameText = (copy) => (copy.level > 0 ? `${copy.id}+${copy.level}` : copy.id);
  const byPickup = copies.slice(0, kept.length)
    .map((copy, order) => ({ copy, order }))
    .sort((a, b) => (isInOrder ? 0 : floorText(a.copy) - floorText(b.copy)) || a.order - b.order)
    .map(({ copy }) => copy);
  const beltText = belt && Number.isFinite(belt.slots) ? beltToText(belt) : [];
  const actNames = slugs(acts).slice(0, MAX_ACTS);
  const text = JSON.stringify({
    v: VERSION,
    // [card, floor (0 starting deck, -1 not known), upgrade floor(s) or -1 came upgraded, enchantment, its floor, card it was transformed from, what a Mad Science was built as]
    d: byPickup.slice(0, MAX_CARDS).map((copy) => {
      const at = cameFrom.findIndex((t) => t.id === copy.id && t.floor === copy.floor);
      const from = at < 0 ? 0 : cameFrom.splice(at, 1)[0].from;
      return trimmed([nameText(copy), floorText(copy), copy.came ? -1 : copy.up?.length ? upgradesToText(copy.up) : 0, copy.enchant || 0, copy.enchantOn ?? 0, from, copy.build]);
    }),
    // [card, floor, floor it left on, "r" removed or "t" transformed, what it became]
    l: copies.slice(kept.length).slice(0, MAX_CARDS).map((copy) => trimmed([nameText(copy), floorText(copy), copy.lostOn, copy.how, copy.into || 0])),
    f: points.slice(0, MAX_FLOORS).map((point, i) => floorToText(point, rows[i])),
    // Left out when the save does not tell them, so "not known" never reads as "none".
    ...(beltText.length > 0 ? { p: beltText } : {}),
    ...(actNames.length > 0 ? { a: actNames } : {}),
  });
  return text.length <= MAX_LOG_CHARS ? text : undefined;
}

// ---- reading: for the run page -----------------------------------------------

/**
 * A floor of null: the save does not say where the card came from.
 * foes: what the save calls the fight or the event; enemies: everyone who stood there, one entry each.
 * @typedef {{ id: string, level: number, floor: number|null, isStarter: boolean, upgradedOn: number[], cameUpgraded: boolean,
 *             enchantment: { id: string, floor: number|null } | null, from: string|null, build: number }} DeckCard
 * @typedef {{ id: string, level: number, floor: number|null, isStarter: boolean, lostOn: number, how: "removed"|"transformed", into: string|null }} LostCard
 * @typedef {{ hp: number|null, maxHp: number|null, gold: number, damage: number, healed: number, goldGained: number, goldSpent: number, goldLost: number,
 *             maxHpGained: number, maxHpLost: number, turns: number, foes: string[], enemies: string[], gained: string[], upgraded: string[], removed: string[],
 *             transformed: Array<[string, string]>, enchanted: Array<[string, string]>, relics: string[], relicsSkipped: string[], relicsLost: string[],
 *             potions: string[], potionsUsed: string[], rest: string[] }} FloorLog
 * belt: every slot, null for an empty one; null when the save did not say. acts: "overgrowth", "hive", "glory"; empty when it did not.
 * @typedef {{ deck: DeckCard[], lost: LostCard[], floors: FloorLog[], belt: Array<string|null>|null, acts: string[] }} RunHistory
 */

const isFloor = (n) => Number.isInteger(n) && n >= 0 && n <= MAX_FLOORS;
const isSlug = (s) => typeof s === "string" && SLUG.test(s);
const count = (n) => (Number.isFinite(n) && n > 0 ? Math.trunc(n) : 0);
const readSlugs = (list) => listOf(list).filter(isSlug).slice(0, MAX_LIST);
const readPairs = (list) => listOf(list).filter((p) => Array.isArray(p) && isSlug(p[0]) && isSlug(p[1])).slice(0, MAX_LIST).map((p) => /** @type {[string, string]} */ ([p[0], p[1]]));

/** "bash+1" -> { id, level } @param {unknown} text */
function readName(text) {
  const match = typeof text === "string" ? /^(.+?)(?:\+(\d{1,2}))?$/.exec(text) : null;
  return match && isSlug(match[1]) ? { id: match[1], level: Number(match[2] ?? 0) } : null;
}

/** @param {any} row @returns {DeckCard|null} */
function readDeckCard(row) {
  const name = Array.isArray(row) ? readName(row[0]) : null;
  if (!name || !(isFloor(row[1]) || row[1] === UNDATED)) return null;
  const upgradedOn = listOf(Array.isArray(row[2]) ? row[2] : [row[2]]).filter((n) => isFloor(n) && n > 0);
  return {
    ...name,
    floor: row[1] === UNDATED ? null : row[1],
    isStarter: row[1] === 0,
    upgradedOn,
    cameUpgraded: row[2] === -1,
    enchantment: isSlug(row[3]) ? { id: row[3], floor: isFloor(row[4]) && row[4] > 0 ? row[4] : null } : null,
    from: isSlug(row[5]) ? row[5] : null,
    build: Number.isInteger(row[6]) && row[6] >= 1 && row[6] <= MAX_BUILD ? row[6] : 0,
  };
}

/** @param {any} row @returns {LostCard|null} */
function readLostCard(row) {
  const name = Array.isArray(row) ? readName(row[0]) : null;
  if (!name || !(isFloor(row[1]) || row[1] === UNDATED) || !isFloor(row[2]) || (row[3] !== "r" && row[3] !== "t")) return null;
  return { ...name, floor: row[1] === UNDATED ? null : row[1], isStarter: row[1] === 0, lostOn: row[2], how: row[3] === "t" ? "transformed" : "removed", into: isSlug(row[4]) ? row[4] : null };
}

/** @param {any} f @returns {FloorLog} */
function readFloor(f) {
  const floor = f && typeof f === "object" ? f : {};
  const hp = Array.isArray(floor.h) && Number.isFinite(floor.h[0]) && Number.isFinite(floor.h[1]) ? floor.h : [null, null];
  return {
    hp: hp[0], maxHp: hp[1], gold: count(floor.g), damage: count(floor.d), healed: count(floor.H),
    goldGained: count(floor.G), goldSpent: count(floor.S), goldLost: count(floor.L),
    maxHpGained: count(floor.M), maxHpLost: count(floor.m), turns: count(floor.t),
    foes: readSlugs(floor.w), enemies: readSlugs(floor.n), gained: readSlugs(floor.c), upgraded: readSlugs(floor.u), removed: readSlugs(floor.x),
    transformed: readPairs(floor.f), enchanted: readPairs(floor.e),
    relics: readSlugs(floor.r), relicsSkipped: readSlugs(floor.R), relicsLost: readSlugs(floor.Q),
    potions: readSlugs(floor.p), potionsUsed: readSlugs(floor.P), rest: readSlugs(floor.b),
  };
}

/**
 * Whatever a history holds that is well formed; the rest is left out.
 * @param {{ d: any[], l: any[], f: any[], p?: unknown, a?: unknown }} raw @returns {RunHistory}
 */
export function historyFrom(raw) {
  return {
    deck: raw.d.slice(0, MAX_CARDS).map(readDeckCard).filter((c) => c !== null),
    lost: raw.l.slice(0, MAX_CARDS).map(readLostCard).filter((c) => c !== null),
    floors: raw.f.slice(0, MAX_FLOORS).map(readFloor),
    belt: Array.isArray(raw.p) && raw.p.length > 0 ? raw.p.slice(0, MAX_BELT).map((id) => (isSlug(id) ? id : null)) : null,
    acts: readSlugs(raw.a).slice(0, MAX_ACTS),
  };
}

/**
 * The history kept on a run, or null when it has none (a run read before
 * this existed, or one from the Steam copy, whose line run-log-line.js
 * reads) or the text is not one.
 * @param {unknown} text @returns {RunHistory | null}
 */
export function readRunLog(text) {
  if (typeof text !== "string" || !text || text.length > MAX_LOG_CHARS) return null;
  let raw;
  try { raw = JSON.parse(text); } catch { return null; }
  if (raw?.v !== VERSION || !Array.isArray(raw.d) || !Array.isArray(raw.l) || !Array.isArray(raw.f)) return null;
  return historyFrom(raw);
}
