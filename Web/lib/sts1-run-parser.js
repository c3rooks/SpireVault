// sts1-run-parser.js
// =========================================================================
// Reads the first game's saves. Slay the Spire writes one JSON file per
// finished run into its own `runs/<CLIMBER>/<time>.run`; this turns one into
// the same run record lib/sts2-run-parser.js makes from a Slay the Spire 2
// save, so every screen reads both games the same way.
//
// The save says what happened on each floor (HP, gold, fights, events,
// campfires, shops) but not where each card in the final deck came from. A
// card's floor is stated only when the save leaves one answer.
//
// Pure: Web/scripts/verify-sts1-parser.mjs loads it into Node.
// =========================================================================

import { MAX_LOG_CHARS, writeRunLog } from "./run-log.js?v=14";

/** Run ids of the first game start with this, so an address names its game. */
export const STS1_ID_PREFIX = "s1-";
const MAX_FLOORS = 400;
const MAX_DECK = 400;
/** Longest list read from a file. An endless climb of 400 floors stays under it. */
const MAX_LIST = 2_000;
const MAX_TEXT = 200;
/** Most acts and rooms read back from an export. */
const MAX_ACTS = 40;

/** The save's climber -> SpireVault's key. */
const CLIMBERS = Object.freeze({ IRONCLAD: "ironclad", THE_SILENT: "silent", DEFECT: "defect", WATCHER: "watcher" });
const STARTERS = Object.freeze({
  ironclad: { strike_r: 5, defend_r: 4, bash: 1 },
  silent: { strike_g: 5, defend_g: 5, survivor: 1, neutralize: 1 },
  defect: { strike_b: 4, defend_b: 4, zap: 1, dualcast: 1 },
  watcher: { strike_p: 4, defend_p: 4, eruption: 1, vigilance: 1 },
});
/** Ascension 10 and up starts with a curse. */
const CURSE_FROM_ASCENSION = 10;

const ROOM_TYPES = Object.freeze({ M: "combat", E: "elite", B: "boss", BOSS: "boss", R: "rest", $: "shop", T: "chest", "?": "event" });
const ROOM_KEYS = Object.freeze({ M: "monster", E: "elite", R: "rest_site", $: "shop", T: "treasure", "?": "event" });
/** What a "?" on the map turned out to be. */
const UNKNOWN_KEYS = Object.freeze({ M: "unknown_monster", $: "unknown_shop", T: "unknown_treasure" });
const FIGHT_KINDS = Object.freeze({ E: "elite", B: "boss", BOSS: "boss" });
const CAMPFIRE = Object.freeze({ REST: "heal", SMITH: "smith", LIFT: "lift", DIG: "dig", RECALL: "recall", PURGE: "toke" });
/** A card reward left alone, or swapped for Max HP. */
const NOT_A_CARD = new Set(["SKIP", "Singing Bowl"]);

/** Every potion's id in the game's own data, its spaces left out. The save lists shop buys by id alone. */
const POTIONS = new Set(`ambrosia ancientpotion attackpotion blessingoftheforge blockpotion bloodpotion bottledmiracle
  colorlesspotion cultistpotion cunningpotion dexteritypotion distilledchaos duplicationpotion elixir elixirpotion
  energypotion entropicbrew essenceofdarkness essenceofsteel explosivepotion fairypotion fearpotion firepotion
  focuspotion fruitjuice gamblersbrew ghostinajar healthpotion heartofiron liquidbronze liquidmemories poisonpotion
  potionslot potionofcapacity powerpotion regenpotion skillpotion smokebomb sneckooil speedpotion stancepotion
  steroidpotion strengthpotion swiftpotion weakpotion`.split(/\s+/));

/** The game writes seeds as numbers and shows them in these letters (no O). */
const SEED_LETTERS = "0123456789ABCDEFGHIJKLMNPQRSTUVWXYZ";

/** @param {unknown} list @returns {any[]} */
const listOf = (list) => (Array.isArray(list) ? list.slice(0, MAX_LIST) : []);
/** @param {unknown} raw */
const textOf = (raw) => (typeof raw === "string" || typeof raw === "number" ? String(raw).slice(0, MAX_TEXT) : "");
/** @param {unknown} n @param {number} [fallback] */
const whole = (n, fallback = 0) => (Number.isFinite(n) ? Math.trunc(/** @type {number} */ (n)) : fallback);

/** "Go for the Eyes" -> "go_for_the_eyes" @param {unknown} raw @returns {string} */
export function slugId(raw) {
  return textOf(raw).toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 64);
}

/** @param {string} id a slug @returns {boolean} */
export function isPotionId(id) {
  return POTIONS.has(id.replaceAll("_", ""));
}

/** "Searing Blow+5" -> { id: "searing_blow", level: 5 } @param {unknown} raw */
function cardOf(raw) {
  const match = /^(.*?)(?:\+(\d{1,3}))?$/.exec(textOf(raw));
  return { id: slugId(match?.[1]), level: Number(match?.[2] ?? 0) };
}
/** @param {{ id: string, level: number }} card */
const cardText = (card) => (card.level > 0 ? `${card.id}+${card.level}` : card.id);
/** Names for the run's log keep their punctuation ("n'loth"). @param {unknown} raw */
const spoken = (raw) => textOf(raw).toLowerCase().replace(/[^a-z0-9:.' -]+/g, " ").trim().slice(0, 50);

/** @param {unknown} raw the save's number, as text @returns {string|null} */
export function seedText(raw) {
  if (typeof raw !== "string" && typeof raw !== "number") return null;
  const text = String(raw).trim();
  if (!/^-?\d{1,20}$/.test(text)) return null;
  let left = BigInt.asUintN(64, BigInt(text));
  const base = BigInt(SEED_LETTERS.length);
  let out = "";
  while (left > 0n) {
    out = SEED_LETTERS[Number(left % base)] + out;
    left /= base;
  }
  return out || "0";
}

/** @param {any} parsed the JSON of one file */
export function isSts1Save(parsed) {
  return Boolean(parsed) && typeof parsed === "object"
    && typeof parsed.character_chosen === "string"
    && Array.isArray(parsed.master_deck) && Array.isArray(parsed.path_per_floor);
}

/** @param {any} save */
function gameModeOf(save) {
  if (save.is_daily === true) return "daily";
  return save.is_trial === true || save.is_endless === true || save.chose_seed === true ? "custom" : "standard";
}

/** Everything the save filed under a floor. @param {any} list @param {number} floor */
const onFloor = (list, floor) => listOf(list).filter((entry) => entry?.floor === floor);

/** Shop buys, sorted by what they are. @param {any} save @param {number} floor */
function boughtOn(save, floor) {
  const floors = listOf(save.item_purchase_floors);
  const relics = new Set(listOf(save.relics).map(slugId));
  const items = listOf(save.items_purchased).filter((_, i) => floors[i] === floor);
  const isPotion = (raw) => isPotionId(slugId(raw));
  return {
    relics: items.filter((raw) => relics.has(slugId(raw))),
    potions: items.filter(isPotion),
    cards: items.filter((raw) => !relics.has(slugId(raw)) && !isPotion(raw)),
  };
}

/** @param {any} save @param {number} floor */
const purgedOn = (save, floor) => listOf(save.items_purged).filter((_, i) => listOf(save.items_purged_floors)[i] === floor);

/**
 * One row per floor, in the words the run log reads (lib/run-log.js).
 * @param {any} save @param {number} floor @param {any} bossRelic the pick from the boss chest here
 */
function floorRow(save, floor, bossRelic) {
  const at = floor - 1;
  const read = (list, i) => (Number.isFinite(listOf(list)[i]) ? whole(list[i]) : null);
  const [hp, maxHp, gold] = [read(save.current_hp_per_floor, at), read(save.max_hp_per_floor, at), read(save.gold_per_floor, at)];
  const [oldHp, oldMax, oldGold] = [read(save.current_hp_per_floor, at - 1), read(save.max_hp_per_floor, at - 1), read(save.gold_per_floor, at - 1)];
  const events = onFloor(save.event_choices, floor);
  const fights = onFloor(save.damage_taken, floor);
  const bought = boughtOn(save, floor);
  const fires = onFloor(save.campfire_choices, floor);
  const damage = [...fights.map((f) => f.damage), ...events.map((e) => e.damage_taken)].reduce((sum, n) => sum + whole(n), 0);
  const rise = (now, before) => (now === null || before === null ? 0 : Math.max(0, now - before));
  const goldFell = rise(oldGold, gold);
  const isShop = listOf(save.path_per_floor)[at] === "$";
  const kind = FIGHT_KINDS[listOf(save.path_per_floor)[at]] ?? "normal";
  const fromEvents = (key) => events.flatMap((e) => listOf(e[key]));
  return {
    ...(hp === null || maxHp === null ? {} : { current_hp: hp, max_hp: maxHp }),
    current_gold: gold ?? 0,
    damage_taken: damage,
    hp_healed: hp === null || oldHp === null ? 0 : Math.max(0, hp - oldHp + damage),
    gold_gained: rise(gold, oldGold),
    gold_spent: isShop ? goldFell : 0,
    gold_lost: isShop ? 0 : goldFell,
    max_hp_gained: rise(maxHp, oldMax),
    max_hp_lost: rise(oldMax, maxHp),
    rooms: [
      ...fights.map((f) => ({ model_id: `${spoken(f.enemies)}_${kind}`, turns_taken: whole(f.turns) })),
      ...events.map((e) => ({ model_id: spoken(e.event_name), turns_taken: 0 })),
    ],
    gained: [
      ...onFloor(save.card_choices, floor).filter((c) => !NOT_A_CARD.has(c.picked)).map((c) => c.picked),
      ...bought.cards, ...fromEvents("cards_obtained"),
    ].map(cardOf),
    upgraded_cards: [...fires.filter((f) => f.key === "SMITH" && f.data).map((f) => cardOf(f.data).id), ...fromEvents("cards_upgraded").map((raw) => cardOf(raw).id)],
    removed: [...purgedOn(save, floor), ...fires.filter((f) => f.key === "PURGE" && f.data).map((f) => f.data), ...fromEvents("cards_removed")].map(cardOf),
    changed: fromEvents("cards_transformed").map(cardOf),
    relic_choices: [
      ...onFloor(save.relics_obtained, floor).map((r) => ({ choice: slugId(r.key), was_picked: true })),
      ...fromEvents("relics_obtained").map((raw) => ({ choice: slugId(raw), was_picked: true })),
      ...(bossRelic?.picked && bossRelic.picked !== "SKIP" ? [{ choice: slugId(bossRelic.picked), was_picked: true }] : []),
      ...listOf(bossRelic?.not_picked).map((raw) => ({ choice: slugId(raw), was_picked: false })),
    ],
    bought_relics: bought.relics.map(slugId),
    relics_removed: fromEvents("relics_lost").map(slugId),
    potion_choices: onFloor(save.potions_obtained, floor).map((p) => ({ choice: slugId(p.key), was_picked: true })),
    bought_potions: bought.potions.map(slugId),
    rest_site_choices: fires.map((f) => CAMPFIRE[f.key] ?? slugId(f.key)),
  };
}

/**
 * Where each copy of a card came from: its floor (0 for the starting deck)
 * and whether it was upgraded by then. A floor of null: the save leaves more
 * than one answer.
 * @param {{ id: string, level: number }[]} deck the final deck, in the order the game kept it
 * @param {Map<string, Gain[]>} gains every time a card is known to have come in (floor 0: start)
 * @param {Map<string, number>} losses how many copies left the deck
 */
function datedDeck(deck, gains, losses) {
  const held = new Map();
  for (const card of deck) held.set(card.id, (held.get(card.id) ?? 0) + 1);
  const seen = new Map();
  return deck.map((card) => {
    const nth = seen.get(card.id) ?? 0;
    seen.set(card.id, nth + 1);
    const gain = settledGain(gains.get(card.id) ?? [], held.get(card.id) ?? 0, losses.get(card.id) ?? 0, nth);
    return { ...card, floor: gain?.floor ?? null, cameUpgraded: (gain?.level ?? 0) > 0 };
  });
}

/** @typedef {{ floor: number, level: number }} Gain */

/** @param {Gain[]} gained @returns {Gain|null} the one way every copy came in */
const onlyGain = (gained) => (gained.length > 0 && gained.every((g) => g.floor === gained[0].floor && g.level === gained[0].level) ? gained[0] : null);

/** @param {Gain[]} gained @param {number} kept @param {number} lost @param {number} nth @returns {Gain|null} */
function settledGain(gained, kept, lost, nth) {
  if (gained.length !== kept + lost) return null;
  return lost === 0 ? gained[nth] : onlyGain(gained);
}

/** @param {{ id: string, level: number, floor: number|null, cameUpgraded: boolean }} card a card as lib/run-log.js reads it from a save */
const savedCard = (card) => ({ id: card.id, current_upgrade_level: card.level, floor_added_to_deck: card.floor, came_upgraded: card.cameUpgraded });

/** @param {any} save @param {string} climber @param {any[]} rows @returns {string|undefined} */
function logOf(save, climber, rows) {
  const deck = listOf(save.master_deck).slice(0, MAX_DECK).map(cardOf).filter((card) => card.id);
  /** @type {Map<string, Gain[]>} */
  const gains = new Map();
  const note = (id, floor, level = 0) => gains.set(id, [...(gains.get(id) ?? []), { floor, level }]);
  for (const [id, count] of Object.entries(STARTERS[climber] ?? {})) for (let i = 0; i < count; i += 1) note(id, 0);
  if (whole(save.ascension_level) >= CURSE_FROM_ASCENSION) note("ascendersbane", 0);
  /** @type {Map<string, number>} */
  const losses = new Map();
  rows.forEach((row, i) => {
    for (const card of row.gained) note(card.id, i + 1, card.level);
    for (const card of [...row.removed, ...row.changed]) losses.set(card.id, (losses.get(card.id) ?? 0) + 1);
  });
  const lostFrom = (card) => {
    const gain = onlyGain(gains.get(card.id) ?? []);
    return savedCard({ ...card, floor: gain?.floor ?? null, cameUpgraded: (gain?.level ?? 0) > 0 });
  };
  const told = rows.map(({ gained, removed, changed, ...row }) => ({
    ...row,
    cards_gained: gained.map((card) => card.id),
    cards_removed: removed.map(lostFrom),
    cards_transformed: changed.map((card) => ({ original_card: lostFrom(card) })),
  }));
  return writeRunLog({ deck: datedDeck(deck, gains, losses).map(savedCard), points: told, statsOf: (row) => row, isInOrder: true });
}

/**
 * The rooms, act by act. An empty slot in the save's path is the floor after
 * a boss: its chest, or the way out.
 * @param {any} save @returns {{ acts: any[], bossFloors: Map<number, any> }}
 */
function pathOf(save) {
  const path = listOf(save.path_per_floor).slice(0, MAX_FLOORS);
  const planned = listOf(save.path_taken);
  const acts = [{ act: 1, nodes: /** @type {any[]} */ ([]) }];
  const bossFloors = new Map();
  let step = 0;
  path.forEach((letter, i) => {
    const floor = i + 1;
    const act = acts[acts.length - 1];
    if (letter === null || letter === undefined) {
      const relic = listOf(save.boss_relics)[act.act - 1];
      if (relic) {
        act.nodes.push({ floor, type: "chest", room: "boss_treasure" });
        bossFloors.set(floor, relic);
      }
      if (i < path.length - 1) acts.push({ act: act.act + 1, nodes: [] });
      return;
    }
    const onMap = planned[step];
    step += 1;
    const type = ROOM_TYPES[letter] ?? "unknown";
    const isBoss = type === "boss";
    const enemy = isBoss ? onFloor(save.damage_taken, floor)[0]?.enemies ?? (floor === save.floor_reached ? save.killed_by : "") : "";
    const room = isBoss ? `${slugId(enemy) || "act"}_boss` : (onMap === "?" && UNKNOWN_KEYS[letter]) || ROOM_KEYS[letter] || "event";
    act.nodes.push({ floor, type, room: room === "act_boss" ? "boss" : room });
  });
  return { acts: acts.filter((act) => act.nodes.length > 0), bossFloors };
}

/** @param {any} choice @returns {{ floor: number, offered: string[], picked: string|null, source: string }} */
function pickOf(choice) {
  const isTaken = typeof choice?.picked === "string" && !NOT_A_CARD.has(choice.picked);
  const picked = isTaken ? cardText(cardOf(choice.picked)) : null;
  return { floor: whole(choice?.floor), offered: [...listOf(choice?.not_picked).map((raw) => cardText(cardOf(raw))), ...(picked ? [picked] : [])], picked, source: "combat" };
}

/**
 * One save as a run, or null when it is not one.
 * @param {any} save @returns {any}
 */
export function parseSts1Run(save) {
  if (!isSts1Save(save)) return null;
  const character = CLIMBERS[save.character_chosen.toUpperCase()] ?? (slugId(save.character_chosen) || null);
  const endedMs = whole(save.timestamp) * 1000;
  const seconds = Math.max(0, whole(save.playtime));
  const isWon = save.victory === true;
  const { acts, bossFloors } = pathOf(save);
  const floors = Math.min(MAX_FLOORS, Math.max(listOf(save.path_per_floor).length, whole(save.floor_reached)));
  const rows = Array.from({ length: floors }, (_, i) => floorRow(save, i + 1, bossFloors.get(i + 1)));
  const log = logOf(save, character ?? "", rows);
  const id = slugId(save.play_id).replace(/_/g, "-") || `${slugId(save.seed_played)}-${whole(save.timestamp)}`;
  return {
    id: `${STS1_ID_PREFIX}${id}`,
    character,
    partySize: 1,
    ascension: Math.min(20, Math.max(0, whole(save.ascension_level))),
    seed: seedText(save.seed_played),
    won: isWon,
    floorReached: whole(save.floor_reached),
    playTimeSeconds: seconds,
    startedAt: endedMs > 0 ? new Date(endedMs - seconds * 1000) : null,
    endedAt: endedMs > 0 ? new Date(endedMs) : null,
    relics: listOf(save.relics).map(slugId).filter(Boolean),
    deckAtEnd: listOf(save.master_deck).slice(0, MAX_DECK).map(cardOf).filter((card) => card.id).map(cardText),
    cardPicks: listOf(save.card_choices).map(pickOf),
    pathByAct: acts,
    buildId: typeof save.build_version === "string" ? save.build_version.slice(0, 32) : null,
    gameMode: gameModeOf(save),
    score: whole(save.score),
    wasAbandoned: !isWon && !save.killed_by,
    killedBy: !isWon && save.killed_by ? slugId(save.killed_by) : null,
    modifiers: listOf(save.daily_mods).map(slugId).filter(Boolean),
    inProgress: false,
    ...(log ? { log } : {}),
  };
}

const MODES = new Set(["standard", "daily", "custom"]);

/** @param {unknown} raw @returns {Date|null} */
function dateOf(raw) {
  const ms = Date.parse(textOf(raw));
  return Number.isFinite(ms) ? new Date(ms) : null;
}

/** @param {any} pick */
const pickAgain = (pick) => ({
  floor: whole(pick?.floor),
  offered: listOf(pick?.offered).map((raw) => cardText(cardOf(raw))),
  picked: typeof pick?.picked === "string" ? cardText(cardOf(pick.picked)) : null,
  source: slugId(pick?.source) || "combat",
});

/** @param {any} act @param {number} i */
const actAgain = (act, i) => ({
  act: whole(act?.act, i + 1),
  nodes: listOf(act?.nodes).slice(0, MAX_FLOORS).map((node) => ({ floor: whole(node?.floor), type: slugId(node?.type), room: slugId(node?.room) })),
});

/**
 * A run from a file SpireVault itself exported, whole: its path, picks and
 * history too. The file may have been edited since, so each part is read as
 * what it should be and nothing else comes in.
 * @param {any} run @returns {any} the run as parseSts1Run gives it, or null
 */
export function rereadSts1Run(run) {
  const id = textOf(run?.id);
  if (!/^s1-[a-z0-9_-]{1,90}$/.test(id)) return null;
  const isWon = run.won === true;
  const log = typeof run.log === "string" && run.log.length <= MAX_LOG_CHARS ? run.log : "";
  const cards = (list) => listOf(list).slice(0, MAX_DECK).map(cardOf).filter((card) => card.id).map(cardText);
  return {
    id,
    character: slugId(run.character) || null,
    partySize: 1,
    ascension: Math.min(20, Math.max(0, whole(run.ascension))),
    seed: slugId(run.seed).toUpperCase() || null,
    won: isWon,
    floorReached: whole(run.floorReached),
    playTimeSeconds: Math.max(0, whole(run.playTimeSeconds)),
    startedAt: dateOf(run.startedAt),
    endedAt: dateOf(run.endedAt),
    relics: listOf(run.relics).map(slugId).filter(Boolean),
    deckAtEnd: cards(run.deckAtEnd),
    cardPicks: listOf(run.cardPicks).map(pickAgain),
    pathByAct: listOf(run.pathByAct).slice(0, MAX_ACTS).map(actAgain),
    buildId: typeof run.buildId === "string" ? run.buildId.slice(0, 32) : null,
    gameMode: MODES.has(run.gameMode) ? run.gameMode : "standard",
    score: whole(run.score),
    wasAbandoned: run.wasAbandoned === true,
    killedBy: isWon ? null : slugId(run.killedBy) || null,
    modifiers: listOf(run.modifiers).map(slugId).filter(Boolean),
    inProgress: false,
    ...(log ? { log } : {}),
  };
}
