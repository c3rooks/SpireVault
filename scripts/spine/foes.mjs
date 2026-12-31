/**
 * How build-foe-art.mjs stages each enemy: which of its skins it wears, which
 * of its parts are the game's own effects and not the creature (floor
 * shadows, smoke, splashes), and which animation it opens on when that is not
 * the plain idle. The first game's list also says who stands in each fight,
 * because its saves name the fight and not the enemies.
 */

/** @typedef {{ skins?: string[], leaveOut?: RegExp, idle?: string|null, isSolid?: boolean, like?: string }} Staging idle null: the resting pose; isSolid: light that would vanish without a backdrop is painted as it is; like: drawn by another enemy's scene */

export const ALWAYS_OUT = /shadow/i;

/** Slay the Spire 2, by scenes/creature_visuals name. @type {Readonly<Record<string, Staging>>} */
export const STAGING_TWO = Object.freeze({
  aeonglass: { leaveOut: /ring_2|liquid_fx/ },
  bowlbug_egg: { skins: ["cocoon"] },
  bowlbug_nectar: { skins: ["goop"] },
  bowlbug_rock: { skins: ["rock"] },
  bowlbug_silk: { skins: ["web"] },
  cubex_construct: { skins: ["moss1", "squareeye"] },
  decimillipede_segment_front: { leaveOut: /hole/ },
  decimillipede_segment_back: { leaveOut: /hole/ },
  decimillipede_segment_middle: { leaveOut: /hole/ },
  eye_with_teeth: { isSolid: true },
  living_fog: { leaveOut: /smoke/ },
  mawler: { idle: null },
  phantasmal_gardener: { skins: ["tall"], leaveOut: /hole/ },
  scroll_of_biting: { skins: ["skin1"], leaveOut: /swirl|center|portal|clipper/ },
  shrinker_beetle: { idle: null },
  soul_nexus: { leaveOut: /soul|collar|squig|wave|ghost|glow/ },
  the_forgotten: { leaveOut: /smoke/ },
  the_lost: { leaveOut: /smoke/ },
  vantom: { leaveOut: /blade|megatail|hook/ },
  waterfall_giant: { leaveOut: /rect|splash|water\d|Anim\d/i },
  // The two halves of one crab, fought and drawn together.
  crusher: { like: "kaiser_crab_boss", leaveOut: /closed_lid/ },
  rocket: { like: "kaiser_crab_boss", leaveOut: /closed_lid/ },
});

/** Little more than smoke or light in the game's files, so nothing to show: these go by name. */
export const NO_PICTURE_TWO = Object.freeze(new Set(["gas_bomb", "parafright"]));

/** The first game's enemies: the folder of each, its name in monsters.json and its opening animation. */
export const FOES_ONE = Object.freeze({
 
  awakened_one: ["theForest/awakenedOne", "AwakenedOne", "Idle_1"], bear: ["theCity/bear", "BanditBear", "Idle"], book_of_stabbing: ["theCity/stabBook", "BookOfStabbing", "Idle"],
  bronze_automaton: ["theCity/automaton", "BronzeAutomaton", "idle"], byrd: ["theCity/byrd/flying", "Byrd", "idle_flap"], centurion: ["theCity/tank", "Centurion", "Idle"],
  champ: ["theCity/champ", "Champ", "Idle"], chosen: ["theCity/chosen", "Chosen", "Idle"], collector: ["theCity/collector", "TheCollector", "idle"],
  corrupt_heart: ["npcs/heart", "CorruptHeart", "idle"], cultist: ["theBottom/cultist", "Cultist", "waving"], darkling: ["theForest/darkling", "Darkling", "Idle"],
  deca: ["theForest/deca", "Deca", "Idle"], donu: ["theForest/donu", "Donu", "Idle"],
  fungi_beast: ["theBottom/fungi", "FungiBeast", "Idle"], giant_head: ["theForest/head", "GiantHead", "idle_open"], gremlin_leader: ["theCity/gremlinleader", "GremlinLeader", "Idle"],
  gremlin_nob: ["theBottom/nobGremlin", "GremlinNob", "animation"], guardian: ["theBottom/boss/guardian", "TheGuardian", "idle"], jaw_worm: ["theBottom/jawWorm", "JawWorm", "idle"],
  lagavulin: ["theBottom/lagavulin", "Lagavulin", "Idle_2"], looter: ["theBottom/looter", "Looter", "idle"],
  maw: ["theForest/maw", "Maw", "idle"],
  mugger: ["theCity/looterAlt", "Mugger", "idle"], mystic: ["theCity/healer", "Healer", "Idle"], nemesis: ["theForest/nemesis", "Nemesis", "Idle"],
  orb_walker: ["theForest/orbWalker", "Orb Walker", "Idle"], pointy: ["theCity/pointy", "BanditChild", "Idle"], reptomancer: ["theForest/mage", "Reptomancer", "Idle"],
  romeo: ["theCity/romeo", "BanditLeader", "Idle"], sentry: ["theBottom/sentry", "Sentry", "idle"],
  shelled_parasite: ["theCity/shellMonster", "Shelled Parasite", "Idle"], slaver_blue: ["theBottom/blueSlaver", "SlaverBlue", "idle"], slaver_red: ["theBottom/redSlaver", "SlaverRed", "idle"],
  slime_boss: ["theBottom/boss/slime", "SlimeBoss", "idle"], snake_plant: ["theCity/snakePlant", "SnakePlant", "Idle"], snecko: ["theCity/reptile", "Snecko", "Idle"],
  spheric_guardian: ["theCity/sphere", "SphericGuardian", "Idle"],
  spire_growth: ["theForest/spireGrowth", "Serpent", "Idle"], spire_shield: ["theEnding/shield", "SpireShield", "Idle"],
  spire_spear: ["theEnding/spear", "SpireSpear", "Idle"], taskmaster: ["theCity/slaverMaster", "SlaverBoss", "idle"], time_eater: ["theForest/timeEater", "TimeEater", "Idle"],
  transient: ["theForest/transient", "Transient", "Idle"], writhing_mass: ["theForest/spaghetti", "WrithingMass", "Idle"],
});

/** Hexaghost has no skeleton: three wheels of flame turn behind its core. */
export const LAYERED_ONE = Object.freeze({
  hexaghost: { name: "Hexaghost", dir: "images/monsters/theBottom/boss/ghost", layers: ["plasma3", "plasma2", "plasma1", "core"] },
});

/**
 * Who stands in each of the first game's fights, as its saves spell them
 * (MonsterHelper). A fight the game deals at random is left out, unless every
 * deal has someone in common: nobody is shown who may not have been there.
 */
export const FIGHTS_ONE = Object.freeze({
  "2 fungi beasts": ["fungi_beast", "fungi_beast"], "2 orb walkers": ["orb_walker", "orb_walker"], "2 thieves": ["looter", "mugger"],
  "3 byrds": ["byrd", "byrd", "byrd"], "4 byrds": ["byrd", "byrd", "byrd", "byrd"], "3 cultists": ["cultist", "cultist", "cultist"],
  "3 darklings": ["darkling", "darkling", "darkling"], "3 sentries": ["sentry", "sentry", "sentry"], automaton: ["bronze_automaton"],
  "awakened one": ["cultist", "cultist", "awakened_one"], "blue slaver": ["slaver_blue"], "book of stabbing": ["book_of_stabbing"],
  "centurion and healer": ["centurion", "mystic"], champ: ["champ"], chosen: ["chosen"], "chosen and byrds": ["byrd", "chosen"],
  collector: ["collector"], "colosseum nobs": ["taskmaster", "gremlin_nob"], "colosseum slavers": ["slaver_blue", "slaver_red"],
  cultist: ["cultist"], "cultist and chosen": ["cultist", "chosen"], "donu and deca": ["deca", "donu"], "giant head": ["giant_head"],
  "gremlin leader": ["gremlin_leader"], "gremlin nob": ["gremlin_nob"], hexaghost: ["hexaghost"], "jaw worm": ["jaw_worm"],
  "jaw worm horde": ["jaw_worm", "jaw_worm", "jaw_worm"], lagavulin: ["lagavulin"], "lagavulin event": ["lagavulin"], looter: ["looter"],
  "masked bandits": ["pointy", "romeo", "bear"], maw: ["maw"], nemesis: ["nemesis"], "orb walker": ["orb_walker"], "red slaver": ["slaver_red"],
  reptomancer: ["reptomancer"], "sentry and sphere": ["sentry", "spheric_guardian"], "shell parasite": ["shelled_parasite"],
  "shelled parasite and fungi": ["shelled_parasite", "fungi_beast"], "shield and spear": ["spire_shield", "spire_spear"],
  slavers: ["slaver_blue", "taskmaster", "slaver_red"], "slime boss": ["slime_boss"], "snake plant": ["snake_plant"], snecko: ["snecko"],
  "sphere and 2 shapes": ["spheric_guardian"], "spheric guardian": ["spheric_guardian"], "spire growth": ["spire_growth"], "the guardian": ["guardian"],
  "the heart": ["corrupt_heart"], "the mushroom lair": ["fungi_beast", "fungi_beast", "fungi_beast"], "time eater": ["time_eater"], transient: ["transient"],
  "writhing mass": ["writhing_mass"],
});

/**
 * The second game's fights that are not one kind of enemy, by the save's name
 * for them without its "_normal" or "_boss". Its saves also list who stood
 * there, so this is only for a run that kept no more than the fight's name.
 * Bowlbugs, slimes and Ruby Raiders are dealt at random, so they are left out.
 */
export const FIGHTS_TWO = Object.freeze({
  cultists: ["calcified_cultist", "damp_cultist"],
  decimillipede: ["decimillipede_segment_front", "decimillipede_segment_middle", "decimillipede_segment_back"],
  kaiser_crab: ["crusher"],
  knights: ["flail_knight", "spectral_knight", "magi_knight"],
  overgrowth_crawlers: ["shrinker_beetle", "fuzzy_wurm_crawler"],
  scrolls_of_biting: ["scroll_of_biting"],
  the_kin: ["kin_follower", "kin_priest", "kin_follower"],
  the_lost_and_forgotten: ["the_lost", "the_forgotten"],
});
