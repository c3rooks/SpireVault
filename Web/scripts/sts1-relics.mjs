// sts1-relics.mjs
// =========================================================================
// The first game's relics and potions, read by running their own class files
// (scripts/sts1-cards-classfile.mjs): name, rarity, picture and the text the
// game shows, with its numbers. Nothing here is typed in by hand.
// Used by scripts/build-sts1-art.mjs.
// =========================================================================

import { EnumValue, Opaque, createMachine } from "./sts1-cards-classfile.mjs";
import { slugId } from "../lib/sts1-run-parser.js?v=14";

const RELICS = "com/megacrit/cardcrawl/relics/";
const POTIONS = "com/megacrit/cardcrawl/potions/";
/** RelicTier -> the rarity words lib/relic-info.js uses. */
const RARITY = Object.freeze({ STARTER: "starter", COMMON: "common", UNCOMMON: "uncommon", RARE: "rare", BOSS: "boss", SHOP: "shop", SPECIAL: "event" });

/** "Gain [E] [E] . NL #yBlock" -> "Gain 2 Energy. Block" @param {string} text */
export function plainText(text) {
  return text
    .replace(/\sNL\s/g, " ")
    .replace(/\[[ERGBW]\](?:\s*\[[ERGBW]\])*/g, (run) => `${run.match(/\[/g)?.length ?? 1} Energy`)
    .replace(/#[a-z](?=\S)/g, "")
    .replace(/\s+/g, " ")
    .replace(/\s+([.,!?])/g, "$1")
    .trim();
}

/** @param {any} jar */
function machineFor(jar, base, construct) {
  return createMachine({
    load: (name) => (jar.has(`${name}.class`) ? jar.read(`${name}.class`) : null),
    natives: {
      ownsClass: (name) => name === base || !(name.startsWith(RELICS) || name.startsWith(POTIONS)) || name.includes("$"),
      getStatic(field) {
        if (field.name === "player") return null;
        if (field.name === "PERIOD") return ".";
        if (field.name === "STRIKE") return { className: "Keyword", fields: { NAMES: [] } };
        if (field.type === `L${field.owner};` && field.name === field.name.toUpperCase()) return new EnumValue(field.owner, field.name);
        return new Opaque(`${field.owner}.${field.name}`);
      },
      call(member, self, args) {
        if (member.owner === "java/lang/StringBuilder") {
          if (member.name === "<init>") { self.text = typeof args[0] === "string" ? args[0] : ""; return { value: undefined }; }
          if (member.name === "append") {
            if (args[0] instanceof Opaque) throw new Error(`text built from ${args[0].label}`);
            self.text += String(args[0]);
            return { value: self };
          }
          if (member.name === "toString") return { value: self.text };
        }
        if (member.owner === "java/lang/String" && member.name === "equals") return { value: Number(self === args[0]) };
        if (member.name === "hasNext") return { value: 0 }; // no tooltips here
        if (member.owner === base && member.name === "<init>") { construct(self, args); return { value: undefined }; }
        return null;
      },
    },
  });
}

const classesIn = (jar, folder, abstract) => jar.names()
  .filter((name) => name.startsWith(folder) && name.endsWith(".class") && !name.includes("$") && !name.slice(folder.length).includes("/"))
  .map((name) => name.slice(0, -".class".length))
  .filter((name) => name !== abstract)
  .sort();

/**
 * @param {any} jar from openJar()
 * @returns {{ relics: Array<{ id: string, slug: string, name: string, rarity: string, picture: string, effect: string }>, problems: string[] }}
 */
export function readRelics(jar) {
  const strings = jar.json("localization/eng/relics.json");
  const base = `${RELICS}AbstractRelic`;
  const machine = machineFor(jar, base, (self, [id, picture, tier]) => {
    self.fields = { ...self.fields, relicId: id, imgUrl: picture, tier, name: strings[id]?.NAME, DESCRIPTIONS: strings[id]?.DESCRIPTIONS ?? [] };
  });
  const relics = [];
  const problems = [];
  for (const className of classesIn(jar, RELICS, base)) {
    try {
      const { fields, ...relic } = machine.create(className);
      const rarity = RARITY[fields.tier?.name];
      if (!rarity || !fields.name) continue; // left in the game's files, never handed out
      const effect = machine.call({ ...relic, fields }, "getUpdatedDescription", "()Ljava/lang/String;");
      relics.push({ id: fields.relicId, slug: slugId(fields.relicId), name: fields.name, rarity, picture: fields.imgUrl, effect: typeof effect === "string" ? plainText(effect) : "" });
    } catch (error) {
      problems.push(`${className}: ${error instanceof Error ? error.message : error}`);
    }
  }
  return { relics, problems };
}

/** Potion names by the key saves use. @param {any} jar @returns {Record<string, string>} */
export function readPotionNames(jar) {
  const strings = jar.json("localization/eng/potions.json");
  return Object.fromEntries(Object.entries(strings).filter(([, s]) => s.NAME).map(([id, s]) => [slugId(id), s.NAME]));
}

/**
 * The fights a save can name, and where the game's Run History takes each
 * one's name from (MonsterHelper.getEncounterName): a monster's own name, or
 * the numbered entry of its list for mixed fights.
 */
const FIGHTS = Object.freeze({
  "Blue Slaver": "SlaverBlue", Cultist: "Cultist", "Jaw Worm": "JawWorm", Looter: "Looter", "Gremlin Gang": 0, "Red Slaver": "SlaverRed",
  "Large Slime": 1, "Exordium Thugs": 2, "Exordium Wildlife": 3, "3 Louse": "FuzzyLouseNormal", "2 Louse": "FuzzyLouseNormal", "2 Fungi Beasts": "FungiBeast",
  "Lots of Slimes": 4, "Small Slimes": 5, "Gremlin Nob": "GremlinNob", Lagavulin: "Lagavulin", "3 Sentries": 23, "Lagavulin Event": "Lagavulin",
  "The Mushroom Lair": "FungiBeast", "The Guardian": "TheGuardian", Hexaghost: "Hexaghost", "Slime Boss": "SlimeBoss",
  "2 Thieves": 6, "3 Byrds": 7, "4 Byrds": 8, Chosen: "Chosen", "Shell Parasite": "Shelled Parasite", "Spheric Guardian": "SphericGuardian",
  "Cultist and Chosen": 24, "3 Cultists": 9, "Chosen and Byrds": 10, "Sentry and Sphere": 11, "Snake Plant": "SnakePlant", Snecko: "Snecko",
  "Centurion and Healer": 12, "Shelled Parasite and Fungi": 13, "Book of Stabbing": "BookOfStabbing", "Gremlin Leader": "GremlinLeader", Slavers: "SlaverBoss",
  "Masked Bandits": 14, "Colosseum Nobs": 15, "Colosseum Slavers": 16, Automaton: "BronzeAutomaton", Champ: "Champ", Collector: "TheCollector",
  Reptomancer: "Reptomancer", Transient: "Transient", "3 Darklings": "Darkling", "3 Shapes": 17, "Jaw Worm Horde": 18, "Orb Walker": "Orb Walker",
  "Spire Growth": "Serpent", Maw: "Maw", "4 Shapes": 19, "Sphere and 2 Shapes": 20, "2 Orb Walkers": 21, Nemesis: "Nemesis", "Writhing Mass": "WrithingMass",
  "Giant Head": "GiantHead", "Time Eater": "TimeEater", "Awakened One": "AwakenedOne", "Donu and Deca": 22, "The Heart": "CorruptHeart", "Shield and Spear": 28,
});
/** Fights the save names by an older key, and the event whose fight has the event's name. */
const SAME_FIGHT = Object.freeze({ "Mysterious Sphere": "Mysterious Sphere" });

/** The fights that end an act. */
export const BOSS_FIGHTS = Object.freeze(["The Guardian", "Hexaghost", "Slime Boss", "Automaton", "Champ", "Collector", "Time Eater", "Awakened One", "Donu and Deca", "The Heart"]);

/** Every fight a save can name -> what the game's Run History calls it. @param {any} jar @returns {Record<string, string>} */
export function readFightNames(jar) {
  const monsters = jar.json("localization/eng/monsters.json");
  const mixed = jar.json("localization/eng/ui.json").RunHistoryMonsterNames.TEXT;
  const nameOf = (source) => (typeof source === "number" ? mixed[source] : monsters[source]?.NAME);
  const named = Object.entries(FIGHTS).map(([key, source]) => {
    const name = nameOf(source);
    if (!name) throw new Error(`no name for the fight "${key}"`);
    return [slugId(key), name];
  });
  return Object.fromEntries([...named, ...Object.entries(SAME_FIGHT).map(([key, name]) => [slugId(key), name])]);
}
