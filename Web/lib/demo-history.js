// demo-history.js
// =========================================================================
// The history of one sample run (lib/demo-runs.js): what each floor did to HP,
// gold, cards, relics and potions, written the way lib/run-log.js keeps a real
// save's. Without it a visitor saw runs with no HP and rooms called "Unknown".
//
// Every run is dealt from its own seed, so the samples are the same on every
// visit. Pure: Web/scripts/verify-demo-runs.mjs loads it into Node.
// =========================================================================

import { ACTS, CLIMBERS, POTIONS } from "./demo-world.js?v=4";

/** @typedef {{ floor: number, type: string, room: string, world: string, isEasy: boolean }} Room */
/** @typedef {{ hp: number, gold: number, belt: string[] }} Climber how they stand after a floor */

const START_GOLD = 99;
const BELT_SLOTS = 3;
/** From this ascension an Ancient gives back only part of the missing HP. */
const WEAK_HEAL_FROM = 2;
const WEAK_HEAL = 0.8;
const CAMPFIRE_HEAL = 0.3;
/** Below this share of full HP a climber rests at a campfire instead of smithing. */
const REST_BELOW = 0.7;
const BURNING_BLOOD = 6;
/** A fight that is not the last leaves at least this much. */
const LEAST_HP = 3;
const EASY_FIGHTS = 3;
/** HP lost by act, turns and gold: [least, most]. */
const FIGHTS = Object.freeze({
  combat: { hurt: [[0, 10], [1, 13], [1, 15]], turns: [2, 5], gold: [10, 19] },
  elite: { hurt: [[7, 20], [8, 24], [9, 27]], turns: [4, 7], gold: [26, 38] },
  boss: { hurt: [[14, 32], [16, 36], [20, 44]], turns: [7, 11], gold: [75, 100] },
});
const CHEST_GOLD = [32, 46];
const PRICES = Object.freeze({ card: [48, 78], relic: [150, 240] });
const CARDS_A_SHOP = 2;
/** How often an event gives gold, and how much. */
const EVENT_GOLD = Object.freeze({ chance: 0.3, gold: [30, 60] });
/** Taking a card out of the deck costs this, and more each time. */
const REMOVAL = Object.freeze({ first: 75, more: 25 });
const POTION_CHANCE = 0.42;
const USE_CHANCE = 0.65;

/** A dealer that gives the same numbers for the same seed. @param {number} seed */
function dealer(seed) {
  let state = seed >>> 0;
  const roll = () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const between = ([least, most]) => least + Math.floor(roll() * (most - least + 1));
  /** @template T @param {ReadonlyArray<T>} list @returns {T[]} */
  const shuffled = (list) => list.map((item) => ({ item, at: roll() })).sort((a, b) => a.at - b.at).map(({ item }) => item);
  return { roll, between, shuffled };
}

const isFight = (room) => Object.prototype.hasOwnProperty.call(FIGHTS, room.type);
const isStrike = (id) => id.startsWith("strike_");
const isAncient = (room) => room.type === "event" && room.room !== "event";

/** Which first act a run went through: the one its boss lives in, or whoever ended the run before that. @param {any[]} pathByAct @param {string|null} lastFight */
function firstAct(pathByAct, lastFight) {
  const fight = pathByAct[0].nodes.find((node) => node.type === "boss")?.room ?? lastFight;
  return enemiesIn("underdocks", fight).length > 0 ? "underdocks" : "overgrowth";
}

/** Every room in order, with the act it is in. @param {any[]} pathByAct @param {string[]} worlds @returns {Room[]} */
const roomsOf = (pathByAct, worlds) => pathByAct.flatMap((act, i) => act.nodes.map((node, at) => ({
  ...node, world: worlds[i], isEasy: act.nodes.slice(0, at).filter((n) => n.type === "combat").length < EASY_FIGHTS,
})));

/**
 * Who or what waits in each room; nobody twice in an act until everyone was met.
 * @param {Room[]} rooms @param {(list: string[]) => string[]} shuffled @param {string|null} ending the fight a loss ended in
 * @returns {string[]} "nibbits_weak", "brain_leech", "" for a room with nobody in it
 */
function meetings(rooms, shuffled, ending) {
  const piles = new Map();
  const next = (world, kind, all) => {
    const pile = piles.get(world + kind)?.length ? piles.get(world + kind) : shuffled(all);
    piles.set(world + kind, pile.slice(1));
    return pile[0];
  };
  return rooms.map((room, i) => {
    const act = ACTS[room.world];
    if (i === rooms.length - 1 && ending) return ending;
    if (room.type === "boss" || isAncient(room)) return room.room;
    if (room.type === "event") return next(room.world, "events", act.events);
    if (room.type === "elite") return next(room.world, "elites", Object.keys(act.elites));
    if (room.type === "combat") return room.isEasy ? next(room.world, "easy", Object.keys(act.easy)) : next(room.world, "hard", Object.keys(act.hard));
    return "";
  });
}

/** Everyone in a fight. @param {string} world @param {string} fight @returns {string[]} */
function enemiesIn(world, fight) {
  const { easy, hard, elites, bosses } = ACTS[world];
  return { ...easy, ...hard, ...elites, ...bosses }[fight] ?? [];
}

/** @typedef {{ gained: number, spent: number, cards: number, relics: number, isRemoving: boolean }} Money what a floor paid, and what it sold */

/** What a climber with this much gold does at a shop: takes a Strike out, then a relic, then cards. @param {number} gold @param {any} deal @param {{ removal: number|null, cardsLeft: number }} how @returns {Money} */
function shopped(gold, { between }, { removal, cardsLeft }) {
  const isRemoving = removal !== null && gold >= removal;
  const afterRemoval = gold - (isRemoving ? removal : 0);
  const relic = between(PRICES.relic);
  const relics = afterRemoval >= relic ? 1 : 0;
  const prices = Array.from({ length: Math.min(CARDS_A_SHOP, cardsLeft) }, () => between(PRICES.card));
  const { left, cards } = prices.reduce((at, price) => (at.left >= price ? { left: at.left - price, cards: at.cards + 1 } : at), { left: afterRemoval - relics * relic, cards: 0 });
  return { gained: 0, spent: gold - left, cards, relics, isRemoving };
}

/**
 * The gold of a whole run, room by room: settled first, so that a shop only
 * gives what was paid for. @param {Room[]} rooms @param {any} deal @param {{ strikes: number, cards: number }} most @returns {Money[]}
 */
function purse(rooms, deal, most) {
  const nothing = { gained: 0, spent: 0, cards: 0, relics: 0, isRemoving: false };
  const earned = (room, isEnd) => {
    if (isEnd) return 0;
    if (isFight(room)) return deal.between(FIGHTS[room.type].gold);
    if (room.type === "chest") return deal.between(CHEST_GOLD);
    return room.type === "event" && !isAncient(room) && deal.roll() < EVENT_GOLD.chance ? deal.between(EVENT_GOLD.gold) : 0;
  };
  return rooms.reduce(({ gold, removed, bought, money }, room, i) => {
    const removal = removed < most.strikes ? REMOVAL.first + REMOVAL.more * removed : null;
    const now = room.type === "shop" ? shopped(gold, deal, { removal, cardsLeft: most.cards - bought }) : { ...nothing, gained: earned(room, i === rooms.length - 1) };
    return { gold: gold + now.gained - now.spent, removed: removed + Number(now.isRemoving), bought: bought + now.cards, money: [...money, now] };
  }, { gold: START_GOLD, removed: 0, bought: 0, money: [] }).money;
}

/**
 * Which floor each thing was found on: the likeliest rooms first, one a floor.
 * What there is no floor left for was not found.
 * @param {string[]} things @param {Room[][]} byLikelihood @param {(list: Room[]) => Room[]} shuffled
 * @returns {Array<{ id: string, floor: number }>}
 */
function placed(things, byLikelihood, shuffled) {
  const floors = byLikelihood.flatMap((rooms) => shuffled(rooms)).map((room) => room.floor);
  return things.slice(0, floors.length).map((id, i) => ({ id, floor: floors[i] }));
}

/** @param {{ common: string[], uncommon: string[], rare: string[], ancient: string[] }} added @param {Room[]} open rooms that can give something @param {Money[]} money @param {any} deal */
function placedCards(added, open, money, { shuffled }) {
  const of = (...types) => open.filter((room) => types.includes(room.type) && !isAncient(room));
  const rare = placed(added.rare, [of("boss"), of("elite"), of("combat")], shuffled);
  const taken = new Set(rare.map((card) => card.floor));
  const sold = open.flatMap((room, i) => Array(money[i].cards).fill(room));
  const free = (rooms) => rooms.filter((room) => !taken.has(room.floor));
  const rest = placed(shuffled([...added.common, ...added.uncommon]), [sold, free(of("combat", "elite")), of("event")], shuffled);
  const ancient = placed(added.ancient, [open.filter((room) => isAncient(room) && room.floor > 1)], shuffled);
  return [...ancient, ...rare, ...rest].sort((a, b) => a.floor - b.floor);
}

/** Every Ancient, treasure room and elite gives a relic, and a shop sells one to who can pay. @param {string[]} relics @param {Room[]} open @param {Money[]} money */
const placedRelics = (relics, open, money) => open
  .filter((room, i) => isAncient(room) || ["chest", "elite"].includes(room.type) || money[i].relics > 0)
  .slice(0, relics.length)
  .map((room, i) => ({ id: relics[i], floor: room.floor }));

/** What a fight did. @param {Room} room @param {Climber} at @param {any} deal @param {{ actIndex: number, isEnd: boolean, isLoss: boolean, heal: number }} how */
function fought(room, at, { roll, between }, { actIndex, isEnd, isLoss, heal }) {
  const { hurt, turns } = FIGHTS[room.type];
  const used = room.type !== "combat" && at.belt.length > 0 && roll() < USE_CHANCE ? at.belt.slice(0, 1) : [];
  const damage = isEnd && isLoss ? at.hp : Math.min(between(hurt[actIndex]), Math.max(0, at.hp - LEAST_HP - between([0, 6])));
  const belt = at.belt.slice(used.length);
  const found = !isEnd && belt.length < BELT_SLOTS && roll() < POTION_CHANCE ? [POTIONS[between([0, POTIONS.length - 1])]] : [];
  return { damage, turns: between(turns), healed: isEnd && isLoss ? 0 : heal, used, found };
}

/** What a room without a fight did. @param {Room} room @param {Climber} at @param {any} deal @param {{ maxHp: number, ancientHeal: number, isPaid: boolean }} how */
function visited(room, at, { roll, between }, { maxHp, ancientHeal, isPaid }) {
  if (isAncient(room)) return { healed: Math.floor((maxHp - at.hp) * ancientHeal) };
  if (room.type === "rest") return at.hp < maxHp * REST_BELOW ? { healed: Math.floor(maxHp * CAMPFIRE_HEAL), rest: "heal" } : { rest: "smith" };
  if (room.type !== "event" || isPaid) return {};
  const luck = roll();
  if (luck < 0.3) return { healed: between([6, 14]) };
  return luck < 0.6 && at.hp > maxHp / 2 ? { damage: between([4, 9]) } : {};
}

/** A floor as lib/run-log.js writes it: nothing for what did not happen. @param {any} floor */
function written({ hp, maxHp, gold, damage, healed, goldGained, goldSpent, turns, foe, enemies, cards, relics, found, used, rest, upgraded, removed }) {
  const row = { h: [hp, maxHp], g: gold, d: damage, H: healed, G: goldGained, S: goldSpent, t: turns, w: foe ? [foe] : [], n: enemies, c: cards, u: upgraded, x: removed, r: relics, p: found, P: used, b: rest ? [rest] : [] };
  return Object.fromEntries(Object.entries(row).filter(([key, value]) => key === "h" || key === "g" || (Array.isArray(value) ? value.length > 0 : value > 0)));
}

/** @typedef {{ id: string, floor: number, up: number }} Copy a card of the deck: the floor it came from (0: from the start) and the one it was upgraded on */

/** The best card a campfire can upgrade: not a Strike or Defend, not upgraded yet. @param {Copy[]} deck @param {number} floor @param {(list: any[]) => any[]} shuffled @returns {number} its place, -1 for none */
function toSmith(deck, floor, shuffled) {
  const [pick] = shuffled(deck.map((card, i) => ({ card, i })).filter(({ card }) => card.floor < floor && card.up === 0 && !/^(strike|defend)_/.test(card.id)));
  return pick ? pick.i : deck.findIndex((card) => card.floor < floor && card.up === 0);
}

/**
 * The run with its history, and with a deck, relics and card choices that agree with it.
 * @param {any} run a sample run: its climber, how it went and the rooms on its path
 * @param {{ cards: { common: string[], uncommon: string[], rare: string[], ancient: string[] }, relics: string[], lastFight: string|null, seed: number }} found
 *   lastFight: the fight a loss ended in, "phrog_parasite_elite"
 */
export function withHistory(run, { cards, relics, lastFight, seed }) {
  const deal = dealer(seed);
  const { maxHp, relic, deck: starting } = CLIMBERS[run.character];
  const worlds = [firstAct(run.pathByAct, lastFight), "hive", "glory"];
  const rooms = roomsOf(run.pathByAct, worlds);
  const met = meetings(rooms, deal.shuffled, lastFight);
  // The last fight gives nothing: the run is over.
  const open = rooms.slice(0, -1);
  const money = purse(rooms, deal, { strikes: starting.filter(isStrike).length, cards: cards.common.length + cards.uncommon.length });
  const gotCards = placedCards(cards, open, money, deal);
  const gotRelics = placedRelics(relics.filter((id) => id !== relic), open, money);
  const on = (list, floor) => list.filter((thing) => thing.floor === floor).map((thing) => thing.id);
  const start = { hp: 0, gold: START_GOLD, belt: [], floors: [], lost: [], deck: [...starting.map((id) => ({ id, floor: 0, up: 0 })), ...gotCards.map((card) => ({ ...card, up: 0 }))] };

  const end = rooms.reduce((at, room, i) => {
    const got = { cards: on(gotCards, room.floor), relics: on(gotRelics, room.floor) };
    const isEnd = i === rooms.length - 1;
    const { gained, spent, isRemoving } = money[i];
    const did = { damage: 0, healed: 0, turns: 0, used: [], found: [], rest: "", ...(isFight(room)
      ? fought(room, at, deal, { actIndex: Math.max(0, worlds.indexOf(room.world)), isEnd, isLoss: !run.won, heal: run.character === "ironclad" ? BURNING_BLOOD : 0 })
      : visited(room, at, deal, { maxHp, ancientHeal: run.ascension >= WEAK_HEAL_FROM ? WEAK_HEAL : 1, isPaid: gained > 0 })) };
    const healed = Math.min(did.healed, maxHp - at.hp + did.damage);
    const hp = at.hp - did.damage + healed;
    const gold = at.gold + gained - spent;
    const smithed = did.rest === "smith" ? toSmith(at.deck, room.floor, deal.shuffled) : -1;
    const out = isRemoving ? at.deck.findIndex((card) => isStrike(card.id)) : -1;
    return {
      hp, gold,
      lost: out < 0 ? at.lost : [...at.lost, [at.deck[out].id, 0, room.floor, "r"]],
      belt: [...at.belt.slice(did.used.length), ...did.found],
      deck: at.deck.map((card, n) => (n === smithed ? { ...card, up: room.floor } : card)).filter((_, n) => n !== out),
      floors: [...at.floors, written({ ...did, goldGained: gained, goldSpent: spent, healed, hp, maxHp, gold, foe: met[i], enemies: isFight(room) ? enemiesIn(room.world, met[i]) : [], cards: got.cards, relics: got.relics, upgraded: smithed < 0 ? [] : [at.deck[smithed].id], removed: out < 0 ? [] : [at.deck[out].id] })],
    };
  }, start);

  const nameOf = (card) => (card.up > 0 ? `${card.id}+1` : card.id);
  return {
    ...run,
    relics: [relic, ...gotRelics.map((found) => found.id)],
    deckAtEnd: end.deck.map(nameOf),
    cardPicks: gotCards.map((card) => ({ floor: card.floor, picked: card.id })),
    log: JSON.stringify({
      v: 1,
      d: end.deck.map((card) => (card.up > 0 ? [nameOf(card), card.floor, card.up] : [card.id, card.floor])),
      l: end.lost,
      f: end.floors,
      p: Array.from({ length: BELT_SLOTS }, (_, i) => end.belt[i] ?? 0),
      a: worlds,
    }),
  };
}
