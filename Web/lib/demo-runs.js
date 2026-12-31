/**
 * Demo run history.
 *
 * Powers the "no auth, no file uploaded" first impression. Every stats tab
 * looks alive the moment someone lands on app.spirevault.app — Overview
 * shows numbers, Characters shows portraits with win rates, Ascensions
 * shows a chart, Top Relics shows actual STS2 relic art, Cards shows
 * actual card images, Recent Runs shows victories and deaths.
 *
 * The data is synthetic but plausible: a player ~120 hours into STS2,
 * pushing Ironclad up the ascension ladder, dabbling in Silent and Defect,
 * occasionally trying Regent, just unlocked Necrobinder. Numbers were
 * tuned to match the shape of real history.json data parsed by
 * `extractRuns()` in stats-engine.js, so the same renderers produce the
 * same UI without any special-casing.
 *
 * Outputs runs in the **post-normalize** shape (the same shape
 * `normalizeRun()` returns), so we can drop them straight into
 * `parsedRuns` without going through the history.json parser.
 *
 * The UI overlays a clear "Sample data — drop your history.json to see
 * your own runs" banner above every stats tab while these are loaded.
 * The moment a real history.json arrives, demo mode flips off and the
 * user's real runs render in the same tabs.
 *
 * What each floor did (HP, gold, cards, relics, potions) is added by
 * lib/demo-history.js, so a sample run opens as full as a real one.
 */

import { ACTS } from "./demo-world.js?v=4";
import { withHistory } from "./demo-history.js?v=4";

const NOW = Date.now();
const DAY = 86_400_000;
const FLOORS_PER_ACT = 17;
/** Place in the act -> the room always there. */
const FIXED_ROOMS = Object.freeze({ 1: "combat", 2: "combat", 8: "chest", 15: "rest" });
const FIRST_ELITE = 5;
/** Places in the act with nobody to lose to: the Ancient, the treasure room and the last campfire. */
const SAFE_ROOMS = Object.freeze([0, 8, 15]);
const LATEST_SHOP = 12;
const RELIC_DRAWS = 40;
const WORLDS_BY_ACT = Object.freeze({ 1: ["overgrowth", "underdocks"], 2: ["hive"], 3: ["glory"] });

// ─── card / relic vocab (real STS2 IDs from our scraped manifest) ─────
// Relic IDs verified against Web/assets/sts2/manifest.json so art
// actually renders on first visit. Format matches what our asset
// library uses (camelCase/no-underscore), not the STS1-style
// snake_case the demo originally used.
const RELICS_COMMON = [
  "anchor", "artofwar", "bagofmarbles",
  "bloodvial", "theboot", "centennialpuzzle", "happyflower", "lantern",
  "letteropener", "mawbank", "meatonthebone", "nunchaku", "shovel",
  "thecourier", "vajra", "akabeko", "bronzescales",
  "oddlysmoothstone", "potionbelt", "regalpillow", "strawberry", "warpaint",
];
const RELICS_RARE = [
  "swordofjade", "kunai", "shuriken", "icecream",
  "runicpyramid", "sneckoeye", "girya", "philosophersstone",
  "tingsha", "ectoplasm", "callingbell", "blackstar",
  "dreamcatcher", "lizardtail", "bookoffiverings",
];

// What each climber can find, by the game's own rarity (lib/card-facts.js) and
// spelled as a save spells it. Every ID has art and a name:
// scripts/check-game-data.mjs fails when one does not.
const CARDS = {
  ironclad: {
    common: ["perfected_strike", "shrug_it_off", "iron_wave", "tremble", "molten_fist", "anger", "body_slam", "pommel_strike", "setup_strike", "armaments", "breakthrough", "sword_boomerang", "blood_wall", "taunt"],
    uncommon: ["flame_barrier", "pillage", "rupture", "rampage", "cruelty", "stomp", "bludgeon", "unrelenting", "evil_eye", "bloodletting", "colossus", "infernal_blade", "drum_of_battle", "second_wind", "battle_trance"],
    rare: ["offering", "pyre", "barricade", "demon_form", "feed", "impervious", "tear_asunder", "dark_embrace", "stoke", "hellraiser", "primal_force"],
    ancient: ["break", "corruption"],
  },
  silent: {
    common: ["untouchable", "deadly_poison", "cloak_and_dagger", "anticipate", "backflip", "leading_strike", "dagger_spray", "prepared", "snakebite", "flick_flack", "dagger_throw", "ricochet", "poisoned_stab", "deflect"],
    uncommon: ["footwork", "accelerant", "accuracy", "bouncing_flask", "noxious_fumes", "haze", "leg_sweep", "dash", "echoing_slash", "hand_trick", "flechettes", "backstab", "bubble_bubble", "finisher", "tactician", "reflex"],
    rare: ["bullet_time", "abrasive", "tracking", "burst", "murder", "knife_trap", "envenom", "blade_of_ink", "corrosive_wave", "shadowmeld", "nightmare", "adrenaline"],
    ancient: ["suppress", "wraith_form"],
  },
  defect: {
    common: ["leap", "boost_away", "go_for_the_eyes", "focused_strike", "hologram", "sweeping_beam", "barrage", "claw", "charge_battery", "cold_snap", "momentum_strike", "gunk_up", "coolheaded", "turbo"],
    uncommon: ["boot_sequence", "white_noise", "fight_through", "glasswork", "chaos", "null", "shadow_shield", "chill", "overclock", "rocket_punch", "scavenge", "sunder", "bulk_up", "loop", "glacier", "hailstorm"],
    rare: ["echo_form", "modded", "rainbow", "buffer", "spinner", "multi_cast", "creative_ai", "meteor_strike", "coolant", "genetic_algorithm", "reboot", "voltaic"],
    ancient: ["quadcast", "biased_cognition"],
  },
  regent: {
    common: ["collision_course", "know_thy_place", "solar_strike", "crescent_spear", "astral_pulse", "guiding_star", "crush_under", "cosmic_indifference", "photon_cut", "cloak_of_stars", "gather_light", "wrought_in_war", "refine_blade", "glitterstream"],
    uncommon: ["bulwark", "parry", "gamma_blast", "summon_forth", "kingly_kick", "quasar", "royal_gamble", "lunar_blast", "terraforming", "monologue", "pale_blue_dot", "reflect", "resonance", "black_hole", "furnace", "kingly_punch"],
    rare: ["i_am_invincible", "make_it_so", "sword_sage", "seven_stars", "arsenal", "bundle_of_joy", "neutron_aegis", "tyranny", "heavenly_drill", "monarchs_gaze", "guards", "heirloom_hammer"],
    ancient: ["meteor_shower", "the_sealed_throne"],
  },
  necrobinder: {
    common: ["poke", "blight_strike", "defy", "fear", "sculpting_strike", "defile", "flatten", "wisp", "drain_power", "grave_warden", "negative_pulse", "scourge", "afterlife", "pull_aggro"],
    uncommon: ["lethality", "calcify", "countdown", "dirge", "rattle", "right_hand_hand", "capture_spirit", "sleight_of_flesh", "spur", "veilpiercer", "death_march", "pagestorm", "danse_macabre", "parse", "deathbringer"],
    rare: ["oblivion", "end_of_days", "eradicate", "soul_storm", "neurosurge", "transfigure", "eidolon", "the_scythe", "spirit_of_ash", "banshees_cry", "demesne", "sentry_mode"],
    ancient: ["forbidden_grimoire", "protector"],
  },
};

// ─── deterministic randomness (so demo data is identical every load) ──
let seedState = 1234567;
function r01() {
  seedState = (seedState * 1664525 + 1013904223) >>> 0;
  return seedState / 4294967295;
}
function rInt(min, max) { return min + Math.floor(r01() * (max - min + 1)); }
function pickFrom(arr) { return arr[Math.floor(r01() * arr.length)]; }
function uniquePicks(arr, n) {
  const copy = [...arr];
  const out = [];
  for (let i = 0; i < n && copy.length; i++) {
    const idx = Math.floor(r01() * copy.length);
    out.push(copy.splice(idx, 1)[0]);
  }
  return out;
}

// ─── builders ─────────────────────────────────────────────────────────
/** The cards a run finds. An Ancient gives one from the second act on. */
function buildFinds(charKey, won, floor) {
  const c = CARDS[charKey];
  const total = won ? rInt(18, 26) : rInt(8, 16);
  const rares = won ? rInt(2, 4) : rInt(0, 2);
  const uncommons = won ? rInt(7, 11) : rInt(3, 6);
  const some = (list, n) => Array.from({ length: n }, () => pickFrom(list));
  return {
    common: some(c.common, Math.max(0, total - rares - uncommons)),
    uncommon: some(c.uncommon, uncommons),
    rare: uniquePicks(c.rare, rares),
    ancient: floor > FLOORS_PER_ACT ? [pickFrom(c.ancient)] : [],
  };
}

/** More relics than any path has places for; the first ones are found. */
const buildRelics = () => uniquePicks([...RELICS_COMMON, ...RELICS_COMMON, ...RELICS_RARE], RELIC_DRAWS).filter((id, at, all) => all.indexOf(id) === at);

const placeInAct = (floor) => (floor - 1) % FLOORS_PER_ACT;

/** The floor a loss ends on: the next one when nothing on this one can kill. */
const lostOn = (floor) => (SAFE_ROOMS.includes(placeInAct(floor)) ? floor + 1 : floor);

/** What can end a run on this floor: the act's boss on its last floor, a normal fight where elites do not stand yet, an elite otherwise. */
function killersOn(floor) {
  const place = placeInAct(floor);
  const [type, kind] = place === FLOORS_PER_ACT - 1 ? ["boss", "bosses"] : place < FIRST_ELITE ? ["combat", "easy"] : ["elite", "elites"];
  const act = Math.min(3, Math.ceil(floor / FLOORS_PER_ACT));
  return { type, fights: WORLDS_BY_ACT[act].flatMap((world) => Object.keys(ACTS[world][kind])) };
}

/** The path of a loss ends in the fight that was lost. */
function endedBy(pathByAct, type, fight) {
  return pathByAct.map((act, i) => (i < pathByAct.length - 1 ? act : {
    ...act,
    nodes: act.nodes.map((node, at) => (at < act.nodes.length - 1 ? node : { floor: node.floor, type, room: type === "boss" ? fight : DEMO_ROOM_KEYS[type] })),
  }));
}

/** Mid-afternoon of the day played, but never later than an hour ago. */
const LATEST_END = 3600_000;

/** Build a synthetic per-act path that matches STS2's actual floor
 *  layout. STS2 has THREE acts in Early Access (no separate
 *  "Architect" act 4 — the Architect is encountered as the act 3
 *  boss / endgame, not its own zone). Each act is ~17 nodes,
 *  ending with a boss tile.
 *
 *  Floor caps:
 *    Act 1:  1–17 (boss at 17)
 *    Act 2: 18–34 (boss at 34)
 *    Act 3: 35–51 (Architect/final boss at 51)
 *
 *  Demo runs are truncated to the floor they reached (with a hard
 *  cap of 51 = full game complete). The Act Timeline never
 *  fabricates a phantom 4th act. */
/** Each act's bosses and Ancients, as real saves name them (room keys, see lib/sts2-run-parser.js). */
const DEMO_ACT_ROOMS = Object.freeze({
  1: { bosses: ["vantom_boss", "ceremonial_beast_boss", "the_kin_boss", "waterfall_giant_boss", "soul_fysh_boss", "lagavulin_matriarch_boss"], ancients: ["neow"] },
  2: { bosses: ["the_insatiable_boss", "knowledge_demon_boss", "kaiser_crab_boss"], ancients: ["tezcatara", "pael", "orobas", "darv"] },
  3: { bosses: ["queen_boss", "test_subject_boss", "aeonglass_boss"], ancients: ["vakuu", "nonupeipe", "tanx", "darv"] },
});
/** Plain room type -> the room key a real save gives it. */
const DEMO_ROOM_KEYS = Object.freeze({ combat: "monster", elite: "elite", event: "event", rest: "rest_site", shop: "shop", chest: "treasure" });

/**
 * The room key for one sample room. Picked from the floor numbers, not the
 * seeded random stream, so adding room detail left every other sample number
 * as it was: some fights, shops and chests sit behind a "?" like in a real run.
 */
function demoRoomKey(type, runFloor, roomFloor, actNum) {
  const act = DEMO_ACT_ROOMS[actNum] || DEMO_ACT_ROOMS[3];
  if (type === "boss") return act.bosses[(runFloor * 7 + actNum * 3) % act.bosses.length];
  const behindUnknown = (roomFloor * 5 + runFloor) % 7 === 0;
  if (behindUnknown && (type === "combat" || type === "shop" || type === "chest")) {
    return `unknown_${DEMO_ROOM_KEYS[type]}`;
  }
  return DEMO_ROOM_KEYS[type];
}

function buildPathByAct(floor) {
  const STS2_MAX_FLOOR = 51;       // act 3 boss
  const nodesPerAct    = FLOORS_PER_ACT;
  const cappedFloor    = Math.min(floor, STS2_MAX_FLOOR);
  const acts = [];
  let currentFloor = 0;
  let actNum = 1;
  while (currentFloor < cappedFloor && actNum <= 3) {
    const remaining     = cappedFloor - currentFloor;
    const thisActNodes  = Math.min(nodesPerAct, remaining);
    const isCompleteAct = thisActNodes === nodesPerAct;
    const actNodes = [];
    for (let i = 0; i < thisActNodes; i += 1) {
      currentFloor += 1;
      // Last node of a complete act is the boss (floor 17, 34, 51).
      // A treasure room halfway, a campfire before the boss, fights to open
      // with and no early elites, as in the game. The rest is dealt at the rate real runs
      // show: mostly fights, then "?" rooms, campfires, elites and shops.
      let type;
      if (i === thisActNodes - 1 && isCompleteAct) {
        type = "boss";
      } else if (i === 0) {
        // Every act opens on an Ancient (Neow in act 1). The draw still
        // happens so the rest of the sample stays the same.
        r01();
        const act = DEMO_ACT_ROOMS[actNum] || DEMO_ACT_ROOMS[3];
        actNodes.push({ floor: currentFloor, type: "event", room: act.ancients[(cappedFloor + actNum) % act.ancients.length] });
        continue;
      } else {
        const r = r01();
        const isShopDue = i === LATEST_SHOP && !actNodes.some((node) => node.type === "shop");
        const fixed = isShopDue ? "shop" : FIXED_ROOMS[i];
        if (fixed)         type = fixed;
        else if (r < 0.45) type = "combat";
        else if (r < 0.58) type = i < FIRST_ELITE ? "combat" : "elite";
        else if (r < 0.76) type = "event";
        else if (r < 0.88) type = "rest";
        else               type = "shop";
      }
      actNodes.push({ floor: currentFloor, type, room: demoRoomKey(type, cappedFloor, currentFloor, actNum) });
    }
    acts.push({ act: actNum, nodes: actNodes });
    actNum += 1;
  }
  return acts;
}

function makeRun({ character, ascension, victory, floor: planned, daysAgo, durationSec }) {
  const floor = victory ? planned : lostOn(planned);
  const charKey = character;  // already lowercase canonical
  const endedMs = Math.min(NOW - daysAgo * DAY + 18 * 3600_000, NOW - LATEST_END);
  const startedAt = new Date(endedMs - durationSec * 1000);
  const endedAt   = new Date(endedMs);
  const cards = buildFinds(charKey, victory, floor);
  const relics = buildRelics();
  const { type, fights } = killersOn(floor);
  const lastFight = victory ? null : pickFrom(fights);
  const path = buildPathByAct(floor);
  const run = {
    id: `demo-${charKey}-${daysAgo}-${ascension}-${rInt(1000, 9999)}`,
    character: charKey,
    ascension,
    seed: `${1_000_000 + daysAgo * 137 + ascension * 17}`,
    won: victory,
    floorReached: floor,
    playTimeSeconds: durationSec,
    startedAt,
    endedAt,
    pathByAct: victory ? path : endedBy(path, type, lastFight),
    // As the save's killer is read: lib/sts2-run-parser.js.
    killedBy: lastFight && lastFight.replace(/_(boss|elite|normal|weak)$/, ""),
  };
  return withHistory(run, { cards, relics, lastFight, seed: daysAgo * 1009 + ascension * 101 + charKey.length * 7 + floor });
}

// ─── the actual demo runs (73 runs across 5 characters, A0–A9) ──────
//
// STS2 Early Access caps ascension at A9 ("combined challenges stack")
// — the previous A10–A18 entries were aspirational sample data from
// when we modeled this on STS1. Trimmed to the real game's range so
// the dashboard never shows ascensions that don't exist in the live
// game. Tuned to feel like a real STS2 player ~80 hours in: heavy
// losses at A7–A9, mixed at A4–A6, comfortable wins at A0–A3. Overall
// win rate ~33% — credible for an active ladder-pusher.
const DEMO_RUNS = [];
const SCHEDULE = {
  ironclad: [
    // A9 — 6 attempts, 1 win (current push)
    [9,  false, 47, 0],  [9,  false, 28, 1],  [9,  false, 51, 3],
    [9,  true,  57, 4],  [9,  false, 39, 6],  [9,  false, 33, 8],
    // A8 — 5 attempts, 2 wins
    [8,  true,  57, 9],  [8,  false, 41, 10], [8,  false, 35, 11],
    [8,  true,  57, 12], [8,  false, 44, 13],
    // A7 — 5 attempts, 2 wins
    [7,  true,  57, 14], [7,  false, 38, 15], [7,  false, 30, 16],
    [7,  true,  57, 17], [7,  false, 27, 18],
    // A6 — 4 attempts, 2 wins
    [6,  true,  57, 19], [6,  false, 33, 20], [6,  true,  57, 21], [6,  false, 41, 22],
    // A5 — 3 attempts, 2 wins
    [5,  true,  57, 23], [5,  false, 36, 24], [5,  true,  57, 25],
    // A4 — 2 attempts, 1 win
    [4,  true,  57, 26], [4,  false, 42, 27],
    // A3–A0 — comfortable wins
    [3,  true,  57, 28], [3,  true,  57, 30],
    [2,  true,  57, 33], [2,  false, 38, 34],
    [1,  true,  57, 38], [0,  true,  57, 42],
  ],
  silent: [
    // A6 push, mixed
    [6,  false, 41, 2],  [6,  false, 28, 5],  [6,  true,  57, 7],
    [5,  false, 35, 9],  [5,  true,  57, 11], [4,  false, 33, 13],
    [4,  false, 22, 16], [3,  true,  57, 18], [3,  false, 31, 20],
    [2,  true,  57, 22], [2,  true,  57, 24], [1,  false, 18, 26],
    [1,  true,  57, 28], [0,  true,  57, 30], [0,  true,  57, 32],
  ],
  defect: [
    [5,  false, 33, 6],  [5,  true,  57, 9],  [4,  false, 41, 12],
    [4,  false, 27, 14], [3,  true,  57, 17], [3,  false, 33, 19],
    [2,  true,  57, 22], [2,  false, 28, 24], [1,  true,  57, 27],
    [1,  true,  57, 33], [0,  false, 22, 36], [0,  true,  57, 38],
    [0,  true,  57, 43],
  ],
  regent: [
    [3,  false, 38, 11], [3,  true,  57, 14], [2,  false, 35, 19],
    [2,  false, 22, 22], [2,  true,  57, 26], [1,  false, 30, 29],
    [1,  true,  57, 32], [0,  false, 30, 39], [0,  true,  57, 45],
  ],
  necrobinder: [
    [0, false, 28, 5],   [0, false, 14, 12],  [0, false, 22, 17],
    [0, true,  57, 19],  [0, false, 31, 24],
  ],
};

for (const [character, list] of Object.entries(SCHEDULE)) {
  for (const [a, w, f, d] of list) {
    // Cap floor at 51 (STS2 max — Act 3 boss). The schedule above
    // uses 57 as a sentinel for "full game complete" because that
    // mirrored the historical STS1 Heart depth, but STS2 has no 4th
    // act. Clamping here keeps the Act Timeline honest: 3 acts max,
    // no phantom "Architect" zone.
    const cappedFloor = Math.min(f, 51);
    DEMO_RUNS.push(makeRun({
      character,
      ascension: a,
      victory: w,
      floor: cappedFloor,
      daysAgo: d,
      durationSec: 1500 + rInt(0, 1500),
    }));
  }
}

// Newest first so Recent Runs renders chronologically right out of the box.
DEMO_RUNS.sort((a, b) => b.endedAt.getTime() - a.endedAt.getTime());

/**
 * Returns a fresh deep copy of the demo runs every call. Renderers
 * sometimes mutate enrichment fields, and we don't want them stomping
 * the shared module-level array.
 */
export function getDemoRuns() {
  return DEMO_RUNS.map((r) => ({
    ...r,
    startedAt: r.startedAt ? new Date(r.startedAt) : null,
    endedAt: r.endedAt ? new Date(r.endedAt) : null,
    relics: [...r.relics],
    deckAtEnd: [...r.deckAtEnd],
    cardPicks: r.cardPicks.map((p) => ({ ...p })),
    pathByAct: Array.isArray(r.pathByAct)
      ? r.pathByAct.map((a) => ({ act: a.act, nodes: a.nodes.map((n) => ({ ...n })) }))
      : undefined,
  }));
}

export const DEMO_META = {
  totalRuns: DEMO_RUNS.length,
};
