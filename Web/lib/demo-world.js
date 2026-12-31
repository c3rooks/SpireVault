// demo-world.js
// =========================================================================
// What a sample run (lib/demo-runs.js) can meet, spelled as a save spells it:
// the climbers and what they start with, the fights and events of each act,
// and potions. Slay the Spire 2, v0.113.
// =========================================================================

/** What a climber starts with. @type {Readonly<Record<string, { maxHp: number, relic: string, deck: string[] }>>} */
export const CLIMBERS = Object.freeze({
  ironclad: { maxHp: 80, relic: "burningblood", deck: [...Array(5).fill("strike_ironclad"), ...Array(4).fill("defend_ironclad"), "bash"] },
  silent: { maxHp: 70, relic: "ringofthesnake", deck: [...Array(5).fill("strike_silent"), ...Array(5).fill("defend_silent"), "neutralize", "survivor"] },
  defect: { maxHp: 75, relic: "crackedcore", deck: [...Array(4).fill("strike_defect"), ...Array(4).fill("defend_defect"), "zap", "dualcast"] },
  regent: { maxHp: 75, relic: "divineright", deck: [...Array(4).fill("strike_regent"), ...Array(4).fill("defend_regent"), "falling_star", "venerate"] },
  necrobinder: { maxHp: 66, relic: "boundphylactery", deck: [...Array(4).fill("strike_necrobinder"), ...Array(4).fill("defend_necrobinder"), "bodyguard", "unleash"] },
});

/**
 * easy: what the first fights of an act are drawn from. Each fight with everyone who stands in it.
 * @typedef {Readonly<Record<string, string[]>>} Fights
 * @type {Readonly<Record<string, { easy: Fights, hard: Fights, elites: Fights, bosses: Fights, events: string[] }>>}
 */
export const ACTS = Object.freeze({
  overgrowth: {
    easy: {
      slimes_weak: ["leaf_slime_s", "twig_slime_m", "twig_slime_s"], shrinker_beetle_weak: ["shrinker_beetle"],
      nibbits_weak: ["nibbit"], fuzzy_wurm_crawler_weak: ["fuzzy_wurm_crawler"],
    },
    hard: {
      vine_shambler_normal: ["vine_shambler"], snapping_jaxfruit_normal: ["snapping_jaxfruit", "flyconid"], mawler_normal: ["mawler"],
      ruby_raiders_normal: ["brute_ruby_raider", "crossbow_ruby_raider", "axe_ruby_raider"], fogmog_normal: ["fogmog"],
      inklets_normal: ["inklet", "inklet", "inklet"], nibbits_normal: ["nibbit", "nibbit"],
    },
    elites: { phrog_parasite_elite: ["phrog_parasite"], bygone_effigy_elite: ["bygone_effigy"], byrdonis_elite: ["byrdonis"] },
    bosses: { vantom_boss: ["vantom"], ceremonial_beast_boss: ["ceremonial_beast"], the_kin_boss: ["kin_follower", "kin_priest", "kin_follower"] },
    events: ["brain_leech", "sapphire_seed", "jungle_maze_adventure", "self_help_book", "dense_vegetation", "sunken_statue", "wellspring", "aroma_of_chaos", "byrdonis_nest", "wood_carvings"],
  },
  underdocks: {
    easy: {
      toadpoles_weak: ["toadpole", "toadpole"], corpse_slugs_weak: ["corpse_slug", "corpse_slug"],
      sludge_spinner_weak: ["sludge_spinner"], seapunk_weak: ["seapunk"],
    },
    hard: {
      cultists_normal: ["calcified_cultist", "damp_cultist"], fossil_stalker_normal: ["fossil_stalker"],
      two_tailed_rats_normal: ["two_tailed_rat", "two_tailed_rat", "two_tailed_rat"], haunted_ship_normal: ["haunted_ship"],
      living_fog_normal: ["living_fog"], punch_construct_normal: ["punch_construct"], sewer_clam_normal: ["sewer_clam"],
    },
    elites: { terror_eel_elite: ["terror_eel"], phantasmal_gardeners_elite: Array(4).fill("phantasmal_gardener"), skulking_colony_elite: ["skulking_colony"] },
    bosses: { waterfall_giant_boss: ["waterfall_giant"], soul_fysh_boss: ["soul_fysh"], lagavulin_matriarch_boss: ["lagavulin_matriarch"] },
    events: ["trash_heap", "room_full_of_cheese", "drowning_beacon", "doors_of_light_and_dark", "abyssal_baths", "sunken_treasury", "the_legends_were_true", "waterlogged_scriptorium", "spiraling_whirlpool", "this_or_that"],
  },
  hive: {
    easy: {
      tunneler_weak: ["tunneler"], exoskeletons_weak: Array(3).fill("exoskeleton"),
      thieving_hopper_weak: ["thieving_hopper"], bowlbugs_weak: ["bowlbug_rock", "bowlbug_nectar"],
    },
    hard: {
      spiny_toad_normal: ["spiny_toad"], louse_progenitor_normal: ["louse_progenitor"], hunter_killer_normal: ["hunter_killer"],
      ovicopter_normal: ["ovicopter"], exoskeletons_normal: Array(4).fill("exoskeleton"), mytes_normal: ["myte", "myte"],
      bowlbugs_normal: ["bowlbug_rock", "bowlbug_silk", "bowlbug_nectar"],
    },
    elites: {
      infested_prisms_elite: ["infested_prism"], entomancer_elite: ["entomancer"],
      decimillipede_elite: ["decimillipede_segment_front", "decimillipede_segment_middle", "decimillipede_segment_back"],
    },
    bosses: { the_insatiable_boss: ["the_insatiable"], knowledge_demon_boss: ["knowledge_demon"], kaiser_crab_boss: ["crusher", "rocket"] },
    events: ["the_lantern_key", "stone_of_all_time", "lost_wisp", "potion_courier", "infested_automaton", "doll_room", "field_of_man_sized_holes", "slippery_bridge", "bugslayer", "spirit_grafter"],
  },
  glory: {
    easy: {
      scrolls_of_biting_weak: Array(3).fill("scroll_of_biting"), turret_operator_weak: ["living_shield", "turret_operator"],
      devoted_sculptor_weak: ["devoted_sculptor"],
    },
    hard: {
      globe_head_normal: ["globe_head"], slimed_berserker_normal: ["slimed_berserker"], owl_magistrate_normal: ["owl_magistrate"],
      axebots_normal: ["axebot", "axebot"], fabricator_normal: ["fabricator"],
      construct_menagerie_normal: ["punch_construct", "cubex_construct", "cubex_construct"], the_lost_and_forgotten_normal: ["the_lost", "the_forgotten"],
      frog_knight_normal: ["frog_knight"],
    },
    elites: { mecha_knight_elite: ["mecha_knight"], knights_elite: ["flail_knight", "spectral_knight", "magi_knight"], soul_nexus_elite: ["soul_nexus"] },
    bosses: { queen_boss: ["queen"], test_subject_boss: ["test_subject"], aeonglass_boss: ["aeonglass"] },
    events: ["hungry_for_mushrooms", "symbiote", "tinker_time", "grave_of_the_forgotten", "reflections", "round_tea_party", "trial", "ranwid_the_elder", "relic_trader"],
  },
});

export const POTIONS = Object.freeze([
  "fire_potion", "energy_potion", "colorless_potion", "strength_potion", "attack_potion", "block_potion", "skill_potion", "weak_potion",
  "vulnerable_potion", "power_potion", "speed_potion", "dexterity_potion", "explosive_ampoule", "flex_potion", "swift_potion",
]);
