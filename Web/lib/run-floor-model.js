// run-floor-model.js
// =========================================================================
// What one floor of a run has to show: who stood there and how the fight
// went, the cards on offer with the one that was taken, relics, potions, and
// what the campfire or the shop did. From the run's history where the device
// has it, from the Steam copy's line of floors where it does not, and from
// the path and the card choices alone for an older copy. It never guesses: an
// enemy is named only when the save, or the fight's own name, settles it.
//
// Pure, like run-page-model.js, which calls it. Drawn by lib/run-floor.js.
// Checked by Web/scripts/verify-run-page.mjs.
// =========================================================================

/**
 * @typedef {import("./run-page-model.js?v=26").Names} Names
 * @typedef {import("./run-page-model.js?v=26").Row} Row
 * @typedef {import("./run-page-model.js?v=26").CardEntry} CardEntry
 * @typedef {import("./run-log.js?v=24").FloorLog} FloorLog
 * @typedef {{ id: string, label: string, src: string|null, width: number, height: number }} Foe
 * @typedef {{ floor: number, typeLabel: string, type?: string, room?: string, src?: string }} FloorNode
 * @typedef {"took"|"upgraded"|"enchanted"|"became"|"removed"|"passed"} Mark
 * @typedef {CardEntry & { mark: Mark, count: number, sub: string }} FloorCard
 * @typedef {{ title: string, icon: string|null, sub: string, say: string, rows: Row[], mark: "got"|"used"|"left"|"lost" }} FloorItem
 * @typedef {{ turns: number, hp: number|null, maxHp: number|null, lost: number, healed: number, gold: number|null, goldUp: number, goldDown: number }} FloorFacts
 * @typedef {{ floor: number, room: string, name: string, kind: string, icon: string, foes: Foe[], facts: FloorFacts,
 *             cards: FloorCard[], items: FloorItem[], rows: Row[] }} FloorEntry
 *   room: "Enemy", "Elite", "Merchant"; name: who or what was there; rows: what has no picture
 */

const MINUS = "\u2212";
const FIGHT = /_(normal|elite|boss|weak|strong)$/;
/** Two enemies that share one body in the game share one picture here. */
const SAME_BODY = Object.freeze({ rocket: "crusher" });
const REST_WORDS = Object.freeze({
  heal: "Rested", smith: "Smithed", dig: "Dug", lift: "Lifted", hatch: "Hatched an egg", kindle: "Kindled",
  cook: "Cooked", evolve: "Evolved", restore: "Restored", mend: "Mended a friend", recall: "Recalled", toke: "Smoked",
});

/** "bash+1" -> "bash" @param {unknown} id */
const plain = (id) => String(id).split("+")[0];
/** The fight a save names ("nibbits_weak" -> "nibbits"), or "" for an event. @param {string} id */
const fightOf = (id) => (FIGHT.test(id) ? id.replace(FIGHT, "") : "");

/**
 * Who stood on this floor.
 * @param {FloorNode} node @param {FloorLog|undefined} log @param {string|null} killer the fight the run ended in, on its last floor only
 * @param {Names} names @returns {Foe[]}
 */
function foesOn(node, log, killer, names) {
  if (log && log.enemies.length > 0) return log.enemies.filter((id) => !log.enemies.includes(SAME_BODY[id])).map((id) => names.foe(id));
  const fights = [...(log?.foes ?? []).map(fightOf), node.type === "boss" ? fightOf(node.room ?? "") : "", killer ?? ""].filter(Boolean);
  const known = fights.map((fight) => names.foesIn(fight)).find((ids) => ids.length > 0) ?? [];
  return known.map((id) => names.foe(id));
}

/** ["Inklet", "Inklet", "Vantom"] -> "Inklet ×2 and Vantom" @param {Foe[]} foes */
function namesOf(foes) {
  const counts = new Map();
  // Three pieces of one Decimillipede are one Decimillipede.
  for (const { id, label } of foes) counts.set(label, new Map(counts.get(label)).set(id, (counts.get(label)?.get(id) ?? 0) + 1));
  const said = [...counts].map(([label, ids]) => (Math.max(...ids.values()) > 1 ? `${label} ×${Math.max(...ids.values())}` : label));
  return said.length < 2 ? said.join("") : `${said.slice(0, -1).join(", ")} and ${said[said.length - 1]}`;
}

/**
 * What to call the floor. The game's own word for a crowd ("Ruby Raiders")
 * reads better than three names in a row.
 * @param {Foe[]} foes @param {string[]} fights @param {string[]} events @param {string} detail what follows "Boss:" or "Ancient:"
 * @param {(id: string) => string} nameFromId
 */
function nameOf(foes, fights, events, detail, nameFromId) {
  const isCrowd = new Set(foes.map((foe) => foe.label)).size > 2;
  if (detail && (foes.length === 0 || foes.length > 1 || isCrowd)) return detail;
  if (foes.length > 0 && !(isCrowd && fights.length > 0)) return namesOf(foes);
  return [...fights, ...events].map(nameFromId).join(", ");
}

/** Copies of one card with one mark are one picture. @param {FloorCard[]} cards */
function grouped(cards) {
  /** @type {Map<string, FloorCard>} */
  const piles = new Map();
  for (const card of cards) {
    const key = `${card.mark}:${card.sub}:${card.key}`;
    const held = piles.get(key);
    piles.set(key, held ? { ...held, count: held.count + 1 } : card);
  }
  return [...piles.values()];
}

/**
 * Every card the floor touched, the taken ones first.
 * @param {any[]} picks the card choices made there @param {FloorLog|undefined} log @param {(id: string) => CardEntry} card @param {Names} names
 * @returns {FloorCard[]}
 */
function cardsOn(picks, log, card, names, nameFromId) {
  const marked = (id, mark, sub) => ({ ...card(String(id)), mark, count: 1, sub });
  const chosen = picks.filter((p) => p?.picked).map((p) => String(p.picked));
  const took = log && log.gained.length > 0 ? log.gained.map((id) => chosen.find((pick) => plain(pick) === id) ?? id) : chosen;
  // Two rewards on one floor reach here as one choice, so a card can be in
  // both lists: whatever was taken was not passed on.
  const got = new Set([...took, ...chosen].map(plain));
  const passed = picks.flatMap((p) => (Array.isArray(p?.offered) ? p.offered : [])).filter((id) => !got.has(plain(id)));
  return grouped([
    ...took.map((id) => marked(id, "took", "Taken here")),
    ...(log?.upgraded ?? []).map((id) => marked(id.includes("+") ? id : `${id}+1`, "upgraded", "Upgraded here")),
    ...(log?.enchanted ?? []).map(([id, enchant]) => ({ ...marked(id, "enchanted", `Enchanted here with ${nameFromId(enchant)}`), enchant: names.enchant(enchant) })),
    ...(log?.transformed ?? []).map(([from, to]) => marked(to, "became", `Was ${names.card(from)}`)),
    ...(log?.removed ?? []).map((id) => marked(id, "removed", "Removed here")),
    ...passed.map((id) => marked(id, "passed", "Passed on")),
  ]);
}

/** @param {FloorLog|undefined} log @param {Names} names @returns {FloorItem[]} */
function itemsOn(log, names) {
  if (!log) return [];
  const item = (read, mark, sub) => (id) => {
    const { label, src, say = "" } = read(id);
    return { title: label, icon: src, sub, say, rows: [], mark };
  };
  return [
    ...log.relics.map(item(names.relic, "got", "Relic from this floor")),
    ...log.potions.map(item(names.potion, "got", "Potion from this floor")),
    ...log.potionsUsed.map(item(names.potion, "used", "Potion used here")),
    ...log.relicsSkipped.map(item(names.relic, "left", "Relic left behind")),
    ...log.relicsLost.map(item(names.relic, "lost", "Relic lost here")),
  ];
}

/** @param {FloorLog|undefined} log @param {number} floor @returns {FloorFacts} */
function factsOf(log, floor) {
  if (!log) return { turns: 0, hp: null, maxHp: null, lost: 0, healed: 0, gold: null, goldUp: 0, goldDown: 0 };
  // The game fills the climber's HP on the first floor and writes it down as healing.
  const isFilling = floor === 1 && log.hp !== null && log.healed >= log.hp;
  return { turns: log.turns, hp: log.hp, maxHp: log.maxHp, lost: log.damage, healed: isFilling ? 0 : log.healed, gold: log.maxHp === null ? null : log.gold, goldUp: log.goldGained, goldDown: log.goldSpent + log.goldLost };
}

/** What has no picture of its own. @param {FloorLog|undefined} log @param {(id: string) => string} nameFromId @returns {Row[]} */
function rowsOf(log, nameFromId) {
  if (!log) return [];
  const maxHp = [log.maxHpGained > 0 ? `+${log.maxHpGained}` : "", log.maxHpLost > 0 ? `${MINUS}${log.maxHpLost}` : ""].filter(Boolean).join(", ");
  return [
    { label: "Campfire", value: log.rest.map((id) => REST_WORDS[id] ?? nameFromId(id)).join(", ") },
    { label: "Max HP", value: maxHp },
  ].filter((row) => row.value);
}

/**
 * Everything one floor did.
 * @param {FloorNode} node @param {FloorLog|undefined} log @param {any[]} picks
 * @param {{ names: Names, killer: string|null, card: (id: string) => CardEntry, nameFromId: (id: string) => string }} options
 * @returns {FloorEntry}
 */
export function floorEntry(node, log, picks, { names, killer, card, nameFromId }) {
  const [room, detail = ""] = node.typeLabel.split(": ");
  const foes = foesOn(node, log, killer, names);
  const fights = (log?.foes ?? []).map(fightOf).filter(Boolean);
  // An Ancient is an event in the save, and its name is already the room's.
  const events = (log?.foes ?? []).filter((id) => !fightOf(id) && nameFromId(id) !== detail);
  const isNamedRoom = room === "Boss" || room === "Ancient";
  const name = nameOf(foes, fights, events, isNamedRoom ? detail : "", nameFromId);
  return {
    floor: node.floor,
    room: isNamedRoom || !detail ? room : detail,
    name: name || (killer ? nameFromId(killer) : ""),
    kind: room === "Ancient" ? "ancient" : node.type ?? "unknown",
    icon: node.src ?? "",
    foes,
    facts: factsOf(log, node.floor),
    cards: cardsOn(picks, log, card, names, nameFromId),
    items: itemsOn(log, names),
    rows: rowsOf(log, nameFromId),
  };
}
