/**
 * The facts on every Slay the Spire 1 card, read from the installed game: the
 * card classes say the cost, type, color, rarity and numbers (plain and
 * upgraded), localization/eng says the words.
 */

import { createMachine, EnumValue, Opaque } from "./sts1-cards-classfile.mjs";

const CARDS = "com/megacrit/cardcrawl/cards/";
const ABSTRACT_CARD = `${CARDS}AbstractCard`;
const CARD_FOLDERS = Object.freeze(["red", "green", "blue", "purple", "colorless", "curses", "status", "tempCards", "optionCards"]);

/** Classes left in the jar that no run can hold: CardLibrary never adds them and no live class makes them. */
export const UNUSED_CLASSES = Object.freeze({
  "blue/Impulse": "never released: no text in the localization files",
  "purple/Discipline": "removed from the game (its own name reads DEPRECATED)",
  "purple/Unraveling": "never released: only a deprecated card refers to it",
});

const COLOR_NAME = Object.freeze({ RED: "ironclad", GREEN: "silent", BLUE: "defect", PURPLE: "watcher", COLORLESS: "colorless", CURSE: "curse" });

/** The string save files use for a card, as a file name. */
export function cardSlug(id) {
  return id.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "");
}

/** AbstractCard's constructors: id, name, one or two image names, cost, description, type, color, rarity, target. */
function constructCard(self, args) {
  const costAt = args.findIndex((value) => typeof value === "number");
  if (costAt < 3) throw new Error(`${self.className}: unexpected AbstractCard constructor`);
  const [cost, rawDescription, type, color, rarity] = args.slice(costAt);
  Object.assign(self.fields, {
    cardID: args[0], name: args[1], originalName: args[1], assetUrl: args[costAt - 1],
    cost, costForTurn: cost, rawDescription, type, color, rarity,
    baseDamage: -1, baseBlock: -1, baseMagicNumber: -1, magicNumber: -1, damage: -1, block: -1,
    timesUpgraded: 0, misc: 0, upgraded: 0,
    tags: new Opaque("tags"),
  });
}

/** The AbstractCard methods that card constructors and upgrade() call. */
const CARD_METHODS = Object.freeze({
  upgradeName(card) {
    card.timesUpgraded += 1;
    card.upgraded = 1;
    card.name = `${card.name}+`;
  },
  upgradeDamage(card, amount) { card.baseDamage += amount; card.upgradedDamage = 1; },
  upgradeBlock(card, amount) { card.baseBlock += amount; card.upgradedBlock = 1; },
  upgradeMagicNumber(card, amount) {
    card.baseMagicNumber += amount;
    card.magicNumber = card.baseMagicNumber;
    card.upgradedMagicNumber = 1;
  },
  upgradeBaseCost(card, cost) { card.cost = cost; card.costForTurn = cost; card.upgradedCost = 1; },
  initializeDescription() {},
  initializeTitle() {},
});

function createNatives(strings) {
  const cardStrings = (id) => {
    const found = strings[id];
    return { className: "CardStrings", fields: found ? { ...found } : { NAME: null, DESCRIPTION: null } };
  };
  return {
    ownsClass: (name) => name === ABSTRACT_CARD || !name.startsWith(CARDS) || name.includes("$"),
    getStatic(field) {
      // Out of combat there is no player, no room and no dungeon: the state the card library shows cards in.
      if (field.name === "player" || field.name === "dungeon") return null;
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
      if (member.name === "getCardStrings") return { value: cardStrings(args[0]) };
      if (member.name === "<init>" && self?.className?.startsWith(CARDS)) {
        constructCard(self, args);
        return { value: undefined };
      }
      const method = self?.className?.startsWith(CARDS) ? CARD_METHODS[member.name] : null;
      return method ? { value: method(self.fields, ...args) } : null;
    },
  };
}

/** What one face of a card says: the numbers in play and which of them the upgrade changed. */
function faceOf(fields, before) {
  return {
    name: fields.name,
    cost: fields.cost,
    text: fields.rawDescription,
    values: { D: fields.baseDamage, B: fields.baseBlock, M: fields.baseMagicNumber },
    changed: {
      name: Boolean(before),
      cost: Boolean(before) && fields.cost !== before.cost,
      D: Boolean(fields.upgradedDamage), B: Boolean(fields.upgradedBlock), M: Boolean(fields.upgradedMagicNumber),
    },
  };
}

function publicType(fields) {
  const type = fields.type.name.toLowerCase();
  const color = type === "status" ? "status" : COLOR_NAME[fields.color.name];
  return { type, color, rarity: fields.rarity.name.toLowerCase() };
}

function problemsOf(card) {
  const problems = [];
  if (!card.color || !["attack", "skill", "power", "curse", "status"].includes(card.type)) problems.push("no type or color");
  if (!["basic", "common", "uncommon", "rare", "special", "curse"].includes(card.rarity)) problems.push("no rarity");
  for (const face of [card.plain, card.plus].filter(Boolean)) {
    if (!Number.isInteger(face.cost)) problems.push("no cost");
    if (!face.name || !face.text) problems.push(`no ${face.name ? "description" : "name"}`);
    for (const [, letter] of (face.text ?? "").matchAll(/!([DBM])!/g)) {
      if (!Number.isInteger(face.values[letter]) || face.values[letter] < 0) problems.push(`no value for !${letter}!`);
    }
  }
  return problems;
}

/**
 * Every card in the game.
 * @returns {{ cards: object[], skipped: object[], problems: string[], classCount: number }}
 */
export function readCards(jar) {
  const strings = jar.json("localization/eng/cards.json");
  const machine = createMachine({
    load: (name) => (jar.has(`${name}.class`) ? jar.read(`${name}.class`) : null),
    natives: createNatives(strings),
  });
  const classNames = jar.names()
    .filter((name) => name.startsWith(CARDS) && name.endsWith(".class") && !name.includes("$"))
    .map((name) => name.slice(CARDS.length, -".class".length))
    .filter((name) => CARD_FOLDERS.includes(name.split("/")[0]))
    .sort();
  const cards = [];
  const skipped = [];
  const problems = [];
  for (const className of classNames) {
    if (UNUSED_CLASSES[className]) { skipped.push({ className, why: UNUSED_CLASSES[className] }); continue; }
    try {
      const card = machine.create(CARDS + className);
      const plain = faceOf(card.fields, null);
      const id = card.fields.cardID;
      const facts = { id, className, slug: cardSlug(id), assetUrl: card.fields.assetUrl, frameColor: card.fields.color.name, ...publicType(card.fields) };
      // canUpgrade() only speaks for campfires: it refuses Burn, which Hexaghost upgrades. The rest of the
      // curses and statuses have an empty upgrade(), so running it settles the question.
      const upgraded = machine.create(CARDS + className);
      machine.call(upgraded, "upgrade", "()V");
      const plus = upgraded.fields.upgraded ? faceOf(upgraded.fields, plain) : null;
      const result = { ...facts, plain, plus };
      problems.push(...problemsOf(result).map((problem) => `${id} (${className}): ${problem}`));
      cards.push(result);
    } catch (error) {
      problems.push(`${className}: ${error.message}`);
    }
  }
  const seen = new Map();
  for (const { slug, id } of cards) {
    if (seen.has(slug)) problems.push(`${id} and ${seen.get(slug)} share the file name ${slug}`);
    seen.set(slug, id);
  }
  return { cards, skipped, problems, classCount: classNames.length };
}
