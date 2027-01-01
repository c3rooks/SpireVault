// run-board.js
// =========================================================================
// A run in one glance, laid out as the game's own Run History: HP, gold, the
// belt, the floor, the time and the relics on top, then a row of rooms for
// each act. Pictures only; what each one is opens over it (card-peek.js) and
// is spoken by a screen reader. Every room is a button that opens its floor
// (lib/run-floor.js, lib/run-walk.js).
// Used by the run page in both looks and by the Overview's Last run widget.
// Pure: model in, HTML out. Styles: lib/run-board.css (rb-*).
// =========================================================================

import { floorHtml, foesHtml } from "./run-floor.js?v=13";

/** @param {unknown} text */
const esc = (text) => String(text ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/**
 * @typedef {{ kind: "heart"|"gold"|"floor"|"clock", label: string, value: string }} Vital
 * @typedef {{ title: string, icon: string|null }} Item
 * @typedef {{ game: 1|2, vitals: Vital[], belt: Array<Item|null>|null, acts: import("./run-board-model.js?v=16").BoardAct[], relics: Item[],
 *             floors: import("./run-floor-model.js?v=10").FloorEntry[] }} Board
 */

const ENDED = Object.freeze({ loss: ", the run ended here", abandon: ", abandoned here" });

/** @param {1|2} game @param {string} name */
const boardIcon = (game, name) => `/assets/sts${game}/run-board-v1/${name}.webp`;

/** @param {Vital} vital @param {1|2} game */
const vitalHtml = ({ kind, label, value }, game) => `<div class="rb-vital" data-kind="${kind}" title="${esc(label)}"><dt class="rb-sr">${esc(label)}</dt><dd><img src="${boardIcon(game, kind)}" alt="" width="22" height="22" decoding="async">${esc(value)}</dd></div>`;

/** @param {ReadonlyArray<Vital>} vitals @param {1|2} game HP, gold, floor and time, each beside the game's own picture for it */
export const vitalsHtml = (vitals, game) => (vitals.length ? `<dl class="rb-vitals">${vitals.map((vital) => vitalHtml(vital, game)).join("")}</dl>` : "");

/** @param {Item} item @param {string} key what opens over it @param {string} name of the class */
function itemHtml(item, key, name) {
  const inside = item.icon ? `<img src="${esc(item.icon)}" alt="" width="34" height="34" loading="lazy" decoding="async" draggable="false">` : `<span class="rb-blank" aria-hidden="true">?</span>`;
  return `<li><button type="button" class="${name}" data-peek="${esc(key)}" aria-label="${esc(item.title)}">${inside}</button></li>`;
}

/** The potions left in the belt and its empty slots. @param {Array<Item|null>|null} belt @param {1|2} game @param {string} [peek] */
export function beltHtml(belt, game, peek = "") {
  if (!belt) return "";
  const empty = belt.filter((slot) => slot === null).length;
  const says = [...belt.filter((slot) => slot !== null).map((slot) => slot.title), empty ? `${empty} empty slot${empty === 1 ? "" : "s"}` : ""].filter(Boolean).join(", ");
  const slots = belt.map((slot, i) => (slot ? itemHtml(slot, `${peek}belt:${i}`, "rb-potion") : `<li class="rb-slot" aria-hidden="true"><img src="${boardIcon(game, "empty-slot")}" alt="" width="24" height="24" decoding="async"></li>`));
  return `<ul class="rb-belt" aria-label="Potions left in the belt: ${esc(says)}" title="Potions left in the belt">${slots.join("")}</ul>`;
}

/** @param {ReadonlyArray<Item>} relics @param {string} [peek] */
export const relicsHtml = (relics, peek = "") => (relics.length ? `<ul class="rb-relics" aria-label="Relics">${relics.map((relic, i) => itemHtml(relic, `${peek}relic:${i}`, "rb-relic")).join("")}</ul>` : "");

/** @param {import("./run-board-model.js?v=16").BoardRoom} room @param {boolean} isPicked */
const roomHtml = (room, isPicked) => `<li><button type="button" class="rb-room"${room.end ? ` data-end="${room.end}"` : ""} data-floor="${esc(room.floor)}" aria-pressed="${isPicked}" aria-label="Floor ${esc(room.floor)}, ${esc(room.label)}${ENDED[room.end] ?? ""}"><img src="${esc(room.src)}" alt="" width="40" height="40" decoding="async" draggable="false"></button></li>`;

/** An act of at most this many rooms leaves space beside it for the floor. */
const SHORT_ACT = 8;

/** Whoever the run's last fight was against, to stand beside its name. @param {Pick<Board, "floors">} board */
export function lastFightHtml({ floors }) {
  const last = floors.at(-1);
  const foes = last ? foesHtml(last) : "";
  return foes ? `<div class="rf-last" data-kind="${esc(last.kind)}">${foes}</div>` : "";
}

/**
 * The path, and the floor that is picked on it: the one the run ended on until another is pressed.
 * @param {Pick<Board, "acts"|"floors">} board @param {{ peek?: string }} [options]
 */
export function walkHtml({ acts, floors }, { peek = "" } = {}) {
  if (acts.length === 0) return "";
  const most = Math.max(...acts.map((act) => act.rooms.length));
  const picked = acts[acts.length - 1].rooms.at(-1)?.floor;
  const floor = floors.find((entry) => entry.floor === picked);
  const rows = acts.map((act) => `<section class="rb-act" aria-label="Act ${act.act}, ${esc(act.name)}"><h4 class="rb-act-name">${esc(act.name)}</h4><ol>${act.rooms.map((room) => roomHtml(room, room.floor === picked)).join("")}</ol></section>`);
  return `<div class="rb-walk${most <= SHORT_ACT ? " is-short" : ""}" data-walk style="--rb-most:${most}"><div class="rb-acts">${rows.join("")}</div>${floor ? `<div class="rb-panel" data-walk-panel data-shows="${floor.floor}" role="group" aria-label="Floor ${floor.floor}" tabindex="-1">${floorHtml(floor, { peek })}</div>` : ""}</div>`;
}

/**
 * @param {Board} board
 * @param {{ peek?: string }} [options] what the keys of the panels start with, so two boards on one page keep apart
 */
export function boardHtml(board, { peek = "" } = {}) {
  const bar = `${vitalsHtml(board.vitals, board.game)}${beltHtml(board.belt, board.game, peek)}${relicsHtml(board.relics, peek)}`;
  return `<div class="rb">${bar ? `<div class="rb-bar">${bar}</div>` : ""}${walkHtml(board, { peek })}</div>`;
}
