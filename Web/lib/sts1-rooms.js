// sts1-rooms.js
// =========================================================================
// The first game's own Run History icons and room names for a run's path.
// The same three exports as lib/run-history-icons.js (Slay the Spire 2), so
// the run page draws either game's path.
//
// Slay the Spire has one icon for every boss and names the fight beside it.
// The pictures are made by scripts/build-sts1-art.mjs.
// Pure: no DOM.
// =========================================================================

const DIR = "/assets/sts1/rooms";

/** The names the game's Run History gives its rooms. */
const ROOMS = Object.freeze({
  monster: "Enemy", elite: "Elite", event: "Unknown", shop: "Merchant", treasure: "Treasure", rest_site: "Rest", boss: "Boss", boss_treasure: "Boss Treasure",
  unknown_monster: "Unknown: Enemy", unknown_shop: "Unknown: Merchant", unknown_treasure: "Unknown: Treasure",
});

/** The fights at the end of an act, by the save's own name for them. */
const BOSSES = Object.freeze({
  the_guardian: "The Guardian", hexaghost: "Hexaghost", slime_boss: "Slime Boss",
  automaton: "Bronze Automaton", champ: "The Champ", collector: "The Collector",
  time_eater: "Time Eater", awakened_one: "Awakened One", donu_and_deca: "Donu and Deca",
  the_heart: "Corrupt Heart",
});

/** Room type -> icon, for a run without room detail. */
const TYPE_ICON = Object.freeze({ combat: "monster", elite: "elite", shop: "shop", rest: "rest_site", event: "event", chest: "treasure", boss: "boss", unknown: "event" });

/** The icons in use and where they are. */
export const RUN_HISTORY_ART = Object.freeze({ dir: DIR, icons: Object.freeze(new Set(Object.keys(ROOMS))), rooms: ROOMS, ancients: Object.freeze({}), bosses: BOSSES });

/** Legend order of the room icons. */
export const ROOM_ICON_ORDER = Object.freeze(["monster", "elite", "event", "unknown_monster", "unknown_shop", "unknown_treasure", "shop", "treasure", "boss_treasure", "rest_site", "boss"]);

/** "gremlin_nob" -> "Gremlin Nob" @param {string} id */
const titleCase = (id) => id.split("_").filter(Boolean).map((word) => word[0].toUpperCase() + word.slice(1)).join(" ");

/**
 * The icon and name for one room of a run's path.
 * @param {{ type?: string, room?: string }} node
 * @returns {{ key: string, src: string, label: string, kind: string }} kind: the room type, for counting rooms by kind
 */
export function roomArt(node) {
  const type = typeof node?.type === "string" && node.type in TYPE_ICON ? node.type : "unknown";
  const room = typeof node?.room === "string" && /^[a-z0-9_]+$/.test(node.room) ? node.room : "";
  if (type === "boss") {
    const fight = room.endsWith("_boss") ? room.slice(0, -"_boss".length) : "";
    const name = fight ? BOSSES[/** @type {keyof typeof BOSSES} */ (fight)] ?? titleCase(fight) : "";
    return { key: "boss", src: `${DIR}/boss.webp`, label: name ? `${ROOMS.boss}: ${name}` : ROOMS.boss, kind: type };
  }
  const key = /** @type {keyof typeof ROOMS} */ (room in ROOMS ? room : TYPE_ICON[/** @type {keyof typeof TYPE_ICON} */ (type)]);
  return { key, src: `${DIR}/${key}.webp`, label: ROOMS[key], kind: type };
}
