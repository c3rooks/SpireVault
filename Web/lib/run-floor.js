// run-floor.js
// =========================================================================
// One floor of a run, drawn: the enemies as the game draws them, how the
// fight went, the cards on offer with the one that was taken, the relics and
// potions. It opens over the page from the path (or stands beside a short one,
// and under it on a phone) and shows the floor picked there (lib/run-walk.js).
// Used by the run page in both looks and by the Overview's Last run widget.
// Pure: model in, HTML out. Styles: lib/run-floor.css (rf-*).
// =========================================================================

import { cardFace } from "./run-page-view.js?v=33";

/** @typedef {import("./run-floor-model.js?v=13").FloorEntry} FloorEntry */
/** @typedef {import("./run-floor-model.js?v=13").Foe} Foe */

const MINUS = "\u2212";
/** What became of the cards, once over each group of them, and of an item, beside its name. */
const MARKS = Object.freeze({
  took: "Took", passed: "Passed", upgraded: "Upgraded", enchanted: "Enchanted", became: "Became", removed: "Removed",
  got: "", used: "Used", left: "Left", lost: "Lost",
});
/** How many bodies fit side by side before they stand behind each other. */
const MOST_FOES = 5;
/** More cards than this, as in a shop, stand in a row of their own under the words. */
const FEW_CARDS = 4;
/** More relics and potions than this, or any beside cards, stand on one line; on a wide page as pictures alone. */
const FEW_ITEMS = 2;
/** More than this, as when a whole deck was handed over, take several rows. */
const ONE_ROW_OF_CARDS = 12;

/** @param {unknown} text */
const esc = (text) => String(text ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** A picture this long on its longer side is sharp at any size the page draws it. */
const FULL_SIZE = 320;

/** @param {Foe} foe one the game itself draws small is held to half its file, where it is sharp on any screen */
function foeImg(foe) {
  const held = Math.max(foe.width, foe.height) < FULL_SIZE ? ` style="max-height:${Math.floor(foe.height / 2)}px"` : "";
  return `<img src="${esc(foe.src)}" alt="${esc(foe.label)}" title="${esc(foe.label)}" width="${foe.width}" height="${foe.height}"${held} decoding="async" draggable="false">`;
}

/** @param {Pick<FloorEntry, "foes">} floor the enemies there is a picture of, as many as fit */
const picturedFoes = (floor) => floor.foes.filter((foe) => foe.src).slice(0, MOST_FOES);

/** @param {FloorEntry} floor them side by side; "" for none */
export function foesHtml(floor) {
  const foes = picturedFoes(floor);
  return foes.length ? `<div class="rf-scene" data-foes="${foes.length}"><div class="rf-foes">${foes.map(foeImg).join("")}</div></div>` : "";
}

/** @param {FloorEntry} floor the enemies, or the room's own icon where there is no picture of any */
function sceneHtml(floor) {
  return foesHtml(floor) || (floor.icon ? `<div class="rf-scene"><img class="rf-icon" src="${esc(floor.icon)}" alt="" width="96" height="96" decoding="async" draggable="false"></div>` : "");
}

/** @param {number} up @param {number} down */
const changeHtml = (up, down) => [up > 0 ? ` <i data-tone="good">+${up}</i>` : "", down > 0 ? ` <i data-tone="bad">${MINUS}${down}</i>` : ""].join("");

/** HP as the bar the game draws under a body, with what the floor took from it. @param {import("./run-floor-model.js?v=13").FloorFacts} facts */
function healthHtml({ hp, maxHp, lost, healed }) {
  if (hp === null || !maxHp) return "";
  const part = (n) => `${Math.round((Math.max(0, Math.min(maxHp, n)) / maxHp) * 1000) / 10}%`;
  return `<div class="rf-health"><dt class="rb-sr">HP</dt><dd><span class="rf-bar" aria-hidden="true" style="--now:${part(hp)};--was:${part(hp + lost)}"></span><b>${hp}/${maxHp}</b>${changeHtml(healed, lost)}</dd></div>`;
}

/** @param {FloorEntry} floor */
function factsHtml({ facts, rows }) {
  const more = [
    facts.turns > 0 ? `<div><dt class="rb-sr">Turns</dt><dd><b>${facts.turns}</b> turn${facts.turns === 1 ? "" : "s"}</dd></div>` : "",
    facts.gold !== null && (facts.goldUp > 0 || facts.goldDown > 0) ? `<div><dt>Gold</dt><dd><b>${facts.gold}</b>${changeHtml(facts.goldUp, facts.goldDown)}</dd></div>` : "",
    ...rows.map((row) => `<div><dt>${esc(row.label)}</dt><dd><b>${esc(row.value)}</b></dd></div>`),
  ].join("");
  const health = healthHtml(facts);
  return health || more ? `<dl class="rf-facts">${health}${more}</dl>` : "";
}

/** One card of the floor; what became of it stands over its group. @param {import("./run-floor-model.js?v=13").FloorCard} card @param {string} key */
function cardHtml(card, key) {
  const says = [card.label, card.count > 1 ? `${card.count} copies` : "", card.sub].filter(Boolean).join(", ");
  const copies = card.count > 1 ? `<span class="rp-card-count" aria-hidden="true">×${card.count}</span>` : "";
  return `<li><button type="button" data-peek="${esc(key)}" aria-label="${esc(says)}"><span class="rp-card-face">${cardFace(card)}</span>${copies}</button></li>`;
}

/**
 * The cards in groups, each named once: "Took", "Passed". They share one row of
 * equal columns, with a narrow one between two groups (lib/run-floor.css).
 * @param {FloorEntry} floor @param {string} peek
 */
function cardsHtml(floor, peek) {
  if (floor.cards.length === 0) return "";
  const keyed = floor.cards.map((card, i) => ({ card, key: `${peek}took:${floor.floor}:${i}` }));
  const marks = [...new Set(floor.cards.map((card) => card.mark))];
  const groups = marks.map((mark) => ({ mark, cards: keyed.filter(({ card }) => card.mark === mark) }));
  const columns = groups.map(({ cards }) => `repeat(${cards.length}, var(--rf-card))`).join(" var(--rf-between) ");
  const startOf = (/** @type {number} */ at) => groups.slice(0, at).reduce((sum, { cards }) => sum + cards.length + 1, 1);
  const drawn = groups.map(({ mark, cards }, at) => `<div class="rf-group" data-mark="${mark}" style="--at:${startOf(at)};--n:${cards.length}"><p class="rf-mark" aria-hidden="true">${MARKS[mark]}</p><ul>${cards.map(({ card, key }) => cardHtml(card, key)).join("")}</ul></div>`);
  return `<div class="rf-cards rp" role="group" aria-label="Cards on this floor" style="--columns:${columns}">${drawn.join("")}</div>`;
}

/** How its cards are laid out. @param {number} count */
function sizeOf(count) {
  if (count > ONE_ROW_OF_CARDS) return " is-wide is-pile";
  if (count > FEW_CARDS) return " is-wide";
  return count > 0 ? " is-few" : "";
}

/** @param {FloorEntry} floor @param {string} peek */
function itemsHtml(floor, peek) {
  if (floor.items.length === 0) return "";
  const items = floor.items.map((item, i) => {
    const mark = MARKS[item.mark] ? `<small>${MARKS[item.mark]}</small> ` : "";
    const picture = item.icon ? `<img src="${esc(item.icon)}" alt="" width="34" height="34" decoding="async" draggable="false">` : "";
    return `<li data-mark="${item.mark}"><button type="button" data-peek="${esc(peek)}item:${floor.floor}:${i}" aria-label="${esc(`${MARKS[item.mark]} ${item.title}`.trim())}">${mark}${picture}<span class="rf-item-name">${esc(item.title)}</span></button></li>`;
  });
  const isBrief = floor.cards.length > 0 || floor.items.length > FEW_ITEMS;
  return `<ul class="rf-items${isBrief ? " is-brief" : ""}" aria-label="Relics and potions on this floor">${items.join("")}</ul>`;
}

/** @param {FloorEntry} floor @param {{ peek?: string }} [options] what the keys of its panels start with */
export function floorHtml(floor, { peek = "" } = {}) {
  // "Merchant" is all there is to say of a shop: the room is then the name.
  const room = floor.name && floor.name !== floor.room ? ` <span>${esc(floor.room)}</span>` : "";
  return `
    <div class="rf${sizeOf(floor.cards.length)}" data-kind="${esc(floor.kind)}" data-foes="${picturedFoes(floor).length}">
      ${sceneHtml(floor)}
      <div class="rf-text">
        <div class="rf-head">
          <p class="rf-where"><b>Floor ${floor.floor}</b>${room}</p>
          <h5 class="rf-name">${esc(floor.name || floor.room)}</h5>
        </div>
        <div class="rf-more">${factsHtml(floor)}${itemsHtml(floor, peek)}</div>
      </div>
      ${cardsHtml(floor, peek)}
    </div>`;
}
