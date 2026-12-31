// run-highlights.js
// =========================================================================
// Which few cards stand for a run: the ones that made it what it was, in the
// order they were picked up. An enchanted card, an Ancient's card, the hardest
// hit, a card taken again and again, a Power that makes the rest of the deck
// stronger; then rarity.
//
// What it cannot know is what a card did in a fight, because the save does not
// say. It goes by what the card is (lib/card-facts.js) and what was done to it.
//
// Pure: Web/scripts/verify-run-highlights.mjs loads it into Node.
// =========================================================================

import { cardFacts } from "./card-facts.js?v=11";
import { pileRows } from "./run-page-model.js?v=24";

/** @typedef {import("./run-page-model.js?v=24").CardEntry} CardEntry */
/** @typedef {{ kind: string, points: number, say: string }} Reason */
/** @typedef {{ best: CardEntry, copies: CardEntry[], order: number, reasons: Reason[] }} Pile */

const POINTS = Object.freeze({
  enchanted: 50, ancient: 45, hardest: 40, copies: 40, scaling: 25, event: 25, rare: 20, deals: 15, uncommon: 10,
  power: 5, upgraded: 5, common: 3, unknown: 3, starter: 1,
});
/** How often a reason counts in full. A deck with eight enchanted cards is about more than enchantments. */
const FULL_WORTH = Object.freeze({ enchanted: 1, copies: 1, ancient: 2, scaling: 2 });
const REPEAT_WORTH = 0.5;
/** Two Powers that both make the deck stronger are what it was built on: the second counts for more. */
const SECOND_ENGINE = 10;
const RARITY = Object.freeze({ a: "ancient", e: "event", r: "rare", u: "uncommon", c: "common", t: "common", b: "starter" });
const SAY = Object.freeze({ ancient: "Ancient card", rare: "Rare card", event: "Event card" });
/** The same in a word or two, to stand under the card. */
const WHY = Object.freeze({ hardest: "Hardest hit", scaling: "Builds the deck", deals: "Deals damage alone" });
/** Copies that make a card the deck's theme; more of a common, which every deck repeats. */
const MANY = 3;
const MANY_COMMONS = 4;

/** @param {CardEntry[]} copies the copy that says the most: enchanted, then upgraded, then first */
const bestOf = (copies) => [...copies].sort((a, b) => Number(Boolean(b.enchant)) - Number(Boolean(a.enchant)) || b.level - a.level)[0];

/** @param {CardEntry[]} copies @param {1|2} game @returns {{ rarity: string, type: string, scaling: number, hit: number } | null} */
const factsOf = (copies, game) => cardFacts(game, copies[0].id, copies.some((c) => c.level > 0));

/**
 * @param {CardEntry[]} copies @param {1|2} game @param {number} hardest the deck's hardest hit
 * @returns {Reason[]} nothing for a card that never stands for a run
 */
function reasonsFor(copies, game, hardest) {
  const facts = factsOf(copies, game);
  const isEnchanted = copies.some((c) => c.enchant);
  if (facts?.rarity === "x" || facts?.rarity === "q") return [];
  if (copies[0].isBasic && !isEnchanted) return [];
  const reason = (kind, say = "") => ({ kind, points: POINTS[kind], say });
  const rarity = facts ? RARITY[facts.rarity] ?? "common" : "unknown";
  const isMany = copies.length >= (rarity === "common" || rarity === "starter" ? MANY_COMMONS : MANY);
  return [
    ...(isEnchanted ? [reason("enchanted")] : []),
    reason(rarity, SAY[rarity]),
    ...(facts && facts.hit > 0 && facts.hit === hardest && rarity !== "starter" ? [reason("hardest", "Hardest hit in the deck")] : []),
    ...(isMany ? [reason("copies", `${copies.length} copies`)] : []),
    ...(facts?.scaling === 2 ? [reason("scaling", "Makes the whole deck stronger")] : []),
    ...(facts?.scaling === 1 ? [reason("deals", "Deals damage on its own")] : []),
    ...(facts?.type === "p" ? [reason("power")] : []),
    ...(copies.some((c) => c.level > 0) ? [reason("upgraded")] : []),
  ];
}

/** @param {Pile} pile @param {ReadonlyMap<string, number>} used how often each reason was used already */
function worth(pile, used) {
  const times = (kind) => used.get(kind) ?? 0;
  const engine = times("scaling") === 1 && pile.reasons.some(({ kind }) => kind === "scaling") ? SECOND_ENGINE : 0;
  return pile.reasons.reduce((sum, { kind, points }) => sum + points * (times(kind) < (FULL_WORTH[kind] ?? Infinity) ? 1 : REPEAT_WORTH), engine);
}

/** One card whatever its upgrades: two Mad Sciences built differently are two. @param {{ id: string, build?: unknown }} card */
export const kindOf = (card) => `${card.id}#${card.build ?? ""}`;

/** @param {CardEntry[]} deck @param {1|2} game @returns {Pile[]} */
function pilesOf(deck, game) {
  // Not Map.groupBy: browsers from before 2024 have none.
  /** @type {Map<string, CardEntry[]>} */
  const byCard = new Map();
  for (const card of deck) byCard.set(kindOf(card), [...(byCard.get(kindOf(card)) ?? []), card]);
  const hardest = Math.max(0, ...[...byCard.values()].map((copies) => factsOf(copies, game)).map((facts) => (facts && facts.rarity !== "b" ? facts.hit : 0)));
  return [...byCard.values()]
    .map((copies) => ({ copies, best: bestOf(copies), order: deck.indexOf(copies[0]), reasons: reasonsFor(copies, game, hardest) }))
    .filter((pile) => pile.reasons.length > 0 && pile.best.src);
}

/** @typedef {CardEntry & { rank: number, why: string }} Highlight rank 1 says the most about the run; why: in a word or two, or the floor it came from */

/** @param {Pile} pile @param {number} rank @returns {Highlight} the card as it is shown, with its strongest reason */
function shown({ best, copies, reasons }, rank) {
  const top = [...reasons].sort((a, b) => b.points - a.points)[0];
  const why = top.kind === "enchanted" ? best.enchant?.label : WHY[top.kind] ?? top.say;
  return { ...best, count: copies.length, tag: "", sub: top.say, why: why || best.tag || best.rows[0]?.value || "", rows: pileRows(copies), line: "", rank };
}

/**
 * @param {import("./run-page-model.js?v=24").RunPage} page
 * @param {1|2} game which game the run is from
 * @param {number} limit
 * @returns {Highlight[]} at most `limit`, in pickup order
 */
export function runHighlights(page, game, limit) {
  const piles = pilesOf(page.deck, game);
  /** @type {Pile[]} */
  let chosen = [];
  while (chosen.length < limit && chosen.length < piles.length) {
    const used = new Map();
    for (const { kind } of chosen.flatMap((pile) => pile.reasons)) used.set(kind, (used.get(kind) ?? 0) + 1);
    const left = piles.filter((pile) => !chosen.includes(pile));
    chosen = [...chosen, left.reduce((a, b) => (worth(b, used) > worth(a, used) ? b : a))];
  }
  return chosen.map((pile, i) => ({ pile, card: shown(pile, i + 1) })).sort((a, b) => a.pile.order - b.pile.order).map(({ card }) => card);
}
