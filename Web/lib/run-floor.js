// run-floor.js
// =========================================================================
// One floor of a run, drawn: the enemies as the game draws them, how the
// fight went, the cards on offer with the one that was taken, the relics and
// potions. It opens over the page from the path (or stands beside a short one,
// and under it on a phone) and shows the floor picked there (lib/run-walk.js).
// Used by the run page in both looks and by the Overview's Last run widget.
// Pure: model in, HTML out. Styles: lib/run-floor.css (rf-*).
// =========================================================================

import { cardFace } from "./run-page-view.js?v=24";

/** @typedef {import("./run-floor-model.js?v=8").FloorEntry} FloorEntry */
/** @typedef {import("./run-floor-model.js?v=8").Foe} Foe */

const MINUS = "\u2212";
/** What became of a card or an item here, under its picture. */
const MARKS = Object.freeze({
  took: "Took", passed: "Passed", upgraded: "Upgraded", enchanted: "Enchanted", became: "Became", removed: "Removed",
  got: "", used: "Used", left: "Left", lost: "Lost",
});
/** How many bodies fit side by side before they stand behind each other. */
const MOST_FOES = 5;
/** More cards than this, as in a shop, are drawn smaller to stay on one row. */
const ONE_ROW_OF_CARDS = 5;

/** @param {unknown} text */
const esc = (text) => String(text ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** A picture this long on its longer side is sharp at any size the page draws it. */
const FULL_SIZE = 320;

/** @param {Foe} foe one the game itself draws small is held to half its file, where it is sharp on any screen */
function foeImg(foe) {
  const held = Math.max(foe.width, foe.height) < FULL_SIZE ? ` style="max-height:${Math.floor(foe.height / 2)}px"` : "";
  return `<img src="${esc(foe.src)}" alt="${esc(foe.label)}" title="${esc(foe.label)}" width="${foe.width}" height="${foe.height}"${held} decoding="async" draggable="false">`;
}

/** @param {FloorEntry} floor the enemies there is a picture of, side by side; "" for none */
export function foesHtml(floor) {
  const foes = floor.foes.filter((foe) => foe.src).slice(0, MOST_FOES);
  return foes.length ? `<div class="rf-scene" data-foes="${foes.length}">${foes.map(foeImg).join("")}</div>` : "";
}

/** @param {FloorEntry} floor the enemies, or the room's own icon where there is no picture of any */
function sceneHtml(floor) {
  return foesHtml(floor) || (floor.icon ? `<div class="rf-scene"><img class="rf-icon" src="${esc(floor.icon)}" alt="" width="96" height="96" decoding="async" draggable="false"></div>` : "");
}

/** @param {number} up @param {number} down */
const changeHtml = (up, down) => [up > 0 ? ` <i data-tone="good">+${up}</i>` : "", down > 0 ? ` <i data-tone="bad">${MINUS}${down}</i>` : ""].join("");

/** HP as the bar the game draws under a body, with what the floor took from it. @param {import("./run-floor-model.js?v=8").FloorFacts} facts */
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

/** @param {FloorEntry} floor @param {string} peek */
function cardsHtml(floor, peek) {
  if (floor.cards.length === 0) return "";
  const cards = floor.cards.map((card, i) => {
    const says = [card.label, card.count > 1 ? `${card.count} copies` : "", card.sub].filter(Boolean).join(", ");
    const copies = card.count > 1 ? `<span class="rp-card-count" aria-hidden="true">×${card.count}</span>` : "";
    return `<li data-mark="${card.mark}"><button type="button" data-peek="${esc(peek)}took:${floor.floor}:${i}" aria-label="${esc(says)}"><span class="rp-card-face">${cardFace(card)}</span>${copies}<span class="rf-mark" aria-hidden="true">${MARKS[card.mark]}</span></button></li>`;
  });
  return `<ul class="rf-cards rp${floor.cards.length > ONE_ROW_OF_CARDS ? " is-many" : ""}" aria-label="Cards on this floor">${cards.join("")}</ul>`;
}

/** @param {FloorEntry} floor @param {string} peek */
function itemsHtml(floor, peek) {
  if (floor.items.length === 0) return "";
  const items = floor.items.map((item, i) => {
    const mark = MARKS[item.mark] ? `<small>${MARKS[item.mark]}</small> ` : "";
    const picture = item.icon ? `<img src="${esc(item.icon)}" alt="" width="34" height="34" decoding="async" draggable="false">` : "";
    return `<li data-mark="${item.mark}"><button type="button" data-peek="${esc(peek)}item:${floor.floor}:${i}">${picture}<span>${mark}${esc(item.title)}</span></button></li>`;
  });
  return `<ul class="rf-items" aria-label="Relics and potions on this floor">${items.join("")}</ul>`;
}

/** @param {FloorEntry} floor @param {{ peek?: string }} [options] what the keys of its panels start with */
export function floorHtml(floor, { peek = "" } = {}) {
  // "Merchant" is all there is to say of a shop: the room is then the name.
  const room = floor.name && floor.name !== floor.room ? ` <span>${esc(floor.room)}</span>` : "";
  return `
    <div class="rf" data-kind="${esc(floor.kind)}">
      ${sceneHtml(floor)}
      <div class="rf-text">
        <p class="rf-where"><b>Floor ${floor.floor}</b>${room}</p>
        <h5 class="rf-name">${esc(floor.name || floor.room)}</h5>
        ${factsHtml(floor)}
        ${itemsHtml(floor, peek)}
      </div>
      ${cardsHtml(floor, peek)}
    </div>`;
}
