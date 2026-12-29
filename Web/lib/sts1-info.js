// sts1-info.js
// =========================================================================
// What the first game says about itself, where the app explains things: its
// 20 ascension levels, its four climbers and its relics. The same shapes as
// ascension-info.js, character-info.js and relic-info.js, which cover
// Slay the Spire 2. The relics' words come with its names
// (assets/sts1/labels.json), read from the game itself.
//
// The one-line rule of each level is the game's own wording (the level-select
// screen); the sentence under it says what that means in numbers. The game is
// finished, so none of this moves between patches.
//
// No DOM. script.js picks this module or the other three when it loads.
// =========================================================================

/** @typedef {{ key: string, label: string, band: [number, number], accent: string, blurb: string }} Tier */

/** Five levels to a band. The keys are Slay the Spire 2's, so the colors match. @type {ReadonlyArray<Tier>} */
export const ASCENSION_TIERS = Object.freeze([
  { key: "standard", label: "Standard", band: [0, 0], accent: "#6dd97c", blurb: "The baseline: the Spire with nothing added." },
  { key: "early", label: "Early climb", band: [1, 5], accent: "#d4af37", blurb: "More elites, enemies that hit harder, and less healing after a boss." },
  { key: "mid", label: "Mid climb", band: [6, 10], accent: "#ff8c42", blurb: "You start hurt and cursed, and everything you meet takes longer to kill." },
  { key: "expert", label: "Expert", band: [11, 15], accent: "#e94560", blurb: "A potion slot gone, fewer upgrades, less gold, less Max HP and worse events." },
  { key: "master", label: "Master", band: [16, 20], accent: "#9b83ff", blurb: "Dearer shops, nastier enemy moves, and two bosses at the end of Act 3." },
]);

const UNKNOWN_TIER = Object.freeze({ key: "unknown", label: "Unknown level", accent: "#6b7280", blurb: "Slay the Spire stops at Ascension 20." });

/** [short name, the game's own line, what it means] */
const LEVELS = Object.freeze([
  ["Baseline", null, "No modifiers. Win here to open Ascension 1."],
  ["More elites", "Elites spawn more often", "About 60% more elites on the map."],
  ["Deadlier enemies", "Normal enemies are deadlier", "Normal enemies deal more damage."],
  ["Deadlier elites", "Elites are deadlier", "Elites deal more damage."],
  ["Deadlier bosses", "Bosses are deadlier", "Bosses deal more damage."],
  ["Weaker heals", "Heal less after Boss battles", "Beating a boss heals 75% of your missing HP instead of all of it."],
  ["Hurt from the start", "Start each run damaged", "You begin with 90% of your HP."],
  ["Tougher enemies", "Normal enemies are tougher", "Normal enemies have more HP and Block."],
  ["Tougher elites", "Elites are tougher", "Elites have more HP and Block."],
  ["Tougher bosses", "Bosses are tougher", "Bosses have more HP and Block."],
  ["Cursed start", "Start each run cursed", "Ascender's Bane starts in your deck, and it can't be removed."],
  ["Fewer potions", "Fewer Potion Slots", "You start with 2 potion slots instead of 3."],
  ["Fewer upgrades", "Upgraded cards appear less often", "Card rewards come upgraded half as often."],
  ["Poor bosses", "Poor bosses", "Bosses drop 25% less gold."],
  ["Lower Max HP", "Lower Max HP", "The Ironclad starts with 5 less Max HP, everyone else with 4 less."],
  ["Worse events", "Unfavorable Events", "Events cost more and give less."],
  ["Dearer shops", "Shops are more costly", "Everything at the Merchant costs 10% more."],
  ["Smarter enemies", "Normal enemies have more challenging movesets and abilities", "Normal enemies use harder moves and stronger abilities."],
  ["Smarter elites", "Elites have more challenging movesets and abilities", "Elites use harder moves and stronger abilities."],
  ["Smarter bosses", "Bosses have more challenging movesets and abilities", "Bosses use harder moves and stronger abilities."],
  ["Double boss", "Double Boss", "You fight two bosses, one after the other, at the end of Act 3. This is the top."],
]);

/** The band a level belongs to. @param {number} level */
export function tierFor(level) {
  return ASCENSION_TIERS.find((tier) => level >= tier.band[0] && level <= tier.band[1]) ?? UNKNOWN_TIER;
}

/** A level's rule in words. @param {number} level */
export function modifierFor(level) {
  const tier = tierFor(level);
  const [title, modifier, detail] = LEVELS[level] ?? [tier.label, null, tier.blurb];
  return { tier, title, modifier, detail };
}

/** The four climbers, in the shape of character-info.js. */
export const CHARACTER_INFO = Object.freeze({
  ironclad: {
    name: "Ironclad",
    tagline: "The remaining soldier of the Ironclads. Sold his soul to harness demonic energies.",
    role: "Strength · Exhaust · Block",
    difficulty: 1,
    summary: "The most forgiving climber: 80 HP and Burning Blood, which heals 6 HP after every fight. That healing pays for early damage, so he can take elites the others have to walk around.",
    mechanics: [
      { title: "Strength", detail: "Every point adds 1 damage to every hit. Heavy Blade counts it three times, and multi-hit attacks such as Twin Strike and Whirlwind use it on each hit." },
      { title: "Exhaust", detail: "Cards that leave the fight for good. Feel No Pain turns each one into Block and Dark Embrace into a card." },
      { title: "Block as damage", detail: "Barricade keeps your Block between turns, Entrench doubles it, and Body Slam hits for all of it." },
      { title: "Paying with HP", detail: "Offering, Bloodletting and Hemokinesis trade HP for energy, cards or damage. Rupture turns the loss into Strength." },
    ],
    archetypes: ["Strength", "Exhaust", "Barricade", "Strikes"],
    tips: [
      "Take damage early in Act 1. Fights before the first elite decide whether you can fight three of them.",
      "Feel No Pain and Dark Embrace want exhaust cards around them. One without the other half does little.",
      "Corruption makes every Skill free and exhausts it: with Feel No Pain it is an engine by itself.",
      "Limit Break+ no longer exhausts, so it doubles your Strength every time you draw it.",
    ],
    playstyle: { aggression: 5, complexity: 2 },
  },
  silent: {
    name: "Silent",
    tagline: "A deadly huntress from the foglands. Eradicates foes with daggers and poisons.",
    role: "Poison · Shivs · Discard",
    difficulty: 3,
    summary: "Her starting deck does little damage and she has no healing of her own, so Act 1 is her hardest stretch. Later she draws and plays more cards than anyone.",
    mechanics: [
      { title: "Poison", detail: "Deals its number at the start of the enemy's turn, then drops by 1. It ignores Block, and Catalyst doubles or triples it." },
      { title: "Shivs", detail: "0-cost attacks for 4 damage. Accuracy makes each one stronger, and After Image gives Block for every card played." },
      { title: "Discard", detail: "Tactician and Reflex pay you when they are discarded. Acrobatics, Calculated Gamble and Concentrate do the discarding." },
      { title: "Weak and dodging", detail: "Piercing Wail, Leg Sweep, Malaise and Wraith Form keep a small health pool alive." },
    ],
    archetypes: ["Poison", "Shivs", "Discard", "Grand Finale"],
    tips: [
      "You need real attacks for Act 1: Dagger Spray, Dash, Predator or a Poisoned Stab are worth more there than a power.",
      "Footwork is the best Block card in long fights. Two of them carry a deck.",
      "Catalyst needs poison to multiply. Take it once you apply poison reliably, not before.",
      "Nightmare and Burst repeat your best card. Hold them for it.",
    ],
    playstyle: { aggression: 3, complexity: 4 },
  },
  defect: {
    name: "Defect",
    tagline: "A combat automaton which became self-aware. Ancient technology allows manipulation of Orbs.",
    role: "Orbs · Focus · Powers",
    difficulty: 3,
    summary: "Channels orbs that act by themselves every turn. Starts slowly and becomes hard to stop once Focus and orb slots are in place.",
    mechanics: [
      { title: "Orbs", detail: "Lightning deals damage, Frost gives Block, Dark grows and then bursts, Plasma gives energy. A full row evokes the oldest one." },
      { title: "Focus", detail: "Raises what every Lightning, Frost and Dark orb does. Defragment and Consume are the usual ways to get it." },
      { title: "Zero-cost attacks", detail: "Claw grows each time it is played, All for One picks every 0-cost card back up, and Scrape finds them." },
      { title: "Powers", detail: "Creative AI, Storm and Heatsinks reward playing powers. Echo Form plays your first card each turn twice." },
    ],
    archetypes: ["Frost and Focus", "Lightning", "Claw", "Dark orbs"],
    tips: [
      "Frost with a little Focus wins long fights: Glacier and Coolheaded are good in almost every deck.",
      "Focus can't help an empty row. Get orbs going first.",
      "Biased Cognition loses 1 Focus every turn. End the fight, or block the loss with Artifact from Core Surge.",
      "Plan for the first two turns. The Defect is weakest before the orbs are out.",
    ],
    playstyle: { aggression: 3, complexity: 4 },
  },
  watcher: {
    name: "Watcher",
    tagline: "A blind ascetic who has come to \"evaluate\" the Spire. Master of the divine Stances.",
    role: "Stances · Retain · Scry",
    difficulty: 4,
    summary: "Changes stance to double her damage, and takes double while she does. The strongest climber when played cleanly, and the quickest to die to one mistake.",
    mechanics: [
      { title: "Wrath", detail: "You deal double damage and take double damage. Finish the fight or leave before your turn ends." },
      { title: "Calm", detail: "Leaving Calm gives 2 energy, which pays for the turn that ends in Wrath." },
      { title: "Divinity", detail: "Reach 10 Mantra for 3 energy and triple damage. It ends when your next turn starts." },
      { title: "Retain", detail: "Protect, Windmill Strike, Sands of Time and others stay in your hand, and some get better while they wait." },
    ],
    archetypes: ["Stance dancing", "Divinity", "Retain", "Pressure Points"],
    tips: [
      "Never end a turn in Wrath unless the fight is over or the enemy isn't attacking.",
      "Rushdown draws 2 cards each time you enter Wrath. With cheap ways in and out it can go on forever.",
      "Keep the deck small. Eruption and Vigilance are already good cards; what you add should come up as often.",
      "Talk to the Hand early in a long fight turns every later hit into Block.",
    ],
    playstyle: { aggression: 5, complexity: 5 },
  },
});

/** @param {string} slug @returns {any} the climber's page, or null */
export function characterInfoFor(slug) {
  return CHARACTER_INFO[String(slug || "").toLowerCase()] ?? null;
}

/** What a relic's rarity is painted in. */
export const RARITY_COLORS = Object.freeze({
  starter: "#888a99", common: "#9aa3b1", uncommon: "#5fa7d8", rare: "#d4af37", boss: "#b27dff", shop: "#5fc28d", event: "#ff8c42",
});

/** @typedef {{ rarity: string, effect: string }} RelicEntry */

/** @type {Readonly<Record<string, RelicEntry>>} */
let relics = Object.freeze({});

/** The relics' words, once labels.json has arrived. @param {Readonly<Record<string, RelicEntry>>} info */
export function setRelicInfo(info) {
  relics = info;
}

/** @param {string} slug @returns {RelicEntry | null} */
export function relicInfoFor(slug) {
  return relics[String(slug || "").trim().toLowerCase()] ?? null;
}
