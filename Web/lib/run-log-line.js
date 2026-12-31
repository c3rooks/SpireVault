// run-log-line.js
// =========================================================================
// A run's whole history (lib/run-log.js) as one short line, for the Steam
// copy: a phone, or a second browser, has nothing else to show a run from.
// Same content as the text kept on the device, without JSON's quotes and
// brackets, which would more than double it inside the copy's own JSON.
//
//   1|deck|lost|belt|acts|floors
//
//   deck, lost   cards joined by ";", a card's fields by "/", as listed in
//                run-log.js, empty where the field is 0
//   belt, acts   joined by ","; an empty belt slot is 0
//   floors       floors joined by ";", a floor's fields by "/", each opening
//                with its letter: "h62,80/g112/t4/ninklet,inklet". Most HP is
//                left out where it is the same as on the floor before.
//
// Checked by Web/scripts/verify-run-log.mjs.
// =========================================================================

import { historyFrom } from "./run-log.js?v=24";

const VERSION = "1";
/** Longest line kept or accepted, matched by the server (Backend/src/runs.ts). A 50-floor run is about 2,000. */
export const MAX_LINE_CHARS = 8_000;
/** What a line is made of: card, relic and enemy ids, numbers, and the separators. */
const LINE = /^[A-Za-z0-9_:.' +>,;/|-]+$/;
const PAIR = ">";
const NUMBERS = "gdHGSLMmt";
const LISTS = "wncuxrRQpPb";
const PAIRS = "fe";

/** @param {unknown} value a field of a card */
const cell = (value) => (Array.isArray(value) ? value.join(",") : value || "");
/** @param {any[]} row */
const rowToText = (row) => row.map(cell).join("/");

/** @param {any} floor @param {number|null} most the most HP on the floor before */
function floorToText(floor, most) {
  const hp = Array.isArray(floor.h) ? [`h${floor.h[0]}${floor.h[1] === most ? "" : `,${floor.h[1]}`}`] : [];
  const rest = Object.entries(floor).filter(([key]) => key !== "h")
    .map(([key, value]) => `${key}${PAIRS.includes(key) ? value.map((pair) => pair.join(PAIR)).join(",") : cell(value)}`);
  return [...hp, ...rest].join("/");
}

/** @param {any[]} floors @param {number} room characters left @returns {string} as many whole floors as fit */
function floorsToText(floors, room) {
  const texts = [];
  let left = room;
  let most = null;
  for (const floor of floors) {
    const text = floorToText(floor, most);
    left -= text.length + 1;
    if (left < 0) break;
    most = Array.isArray(floor.h) ? floor.h[1] : most;
    texts.push(text);
  }
  return texts.join(";");
}

/**
 * @param {string | undefined} log the text writeRunLog made
 * @returns {string | undefined} undefined when there is nothing to tell, or no room to tell the deck
 */
export function logToLine(log) {
  if (!log) return undefined;
  const { d, l, p = [], a = [], f } = JSON.parse(log);
  const head = [VERSION, d.map(rowToText).join(";"), l.map(rowToText).join(";"), p.join(","), a.join(","), ""].join("|");
  if (head.length > MAX_LINE_CHARS) return undefined;
  const line = head + floorsToText(f, MAX_LINE_CHARS - head.length);
  return LINE.test(line) ? line : undefined;
}

/** @param {string} text @param {string} by */
const split = (text, by) => (text === "" ? [] : text.split(by));
/** "" -> 0, "12" -> 12, "bash" -> "bash" @param {string} text */
const valueOf = (text) => (/^-?\d*$/.test(text) ? Number(text) : text);

/** @param {string} text @param {number} manyAt the field that may hold more than one floor, -1 for none */
function rowFromText(text, manyAt) {
  // A card's name is always a name, even a mod's that is only digits.
  return text.split("/").map((field, i) => (i === 0 ? field : i === manyAt && field.includes(",") ? field.split(",").map(Number) : valueOf(field)));
}

/** @param {string} text @param {number|null} most @returns {any} a floor as writeRunLog writes it */
function floorFromText(text, most) {
  return Object.fromEntries(split(text, "/").map((field) => {
    const key = field[0];
    const said = field.slice(1);
    if (key === "h") {
      const [hp, maxHp] = said.split(",");
      return [key, [Number(hp), maxHp === undefined ? most : Number(maxHp)]];
    }
    if (NUMBERS.includes(key)) return [key, Number(said)];
    if (PAIRS.includes(key)) return [key, said.split(",").map((pair) => pair.split(PAIR))];
    return [key, LISTS.includes(key) ? said.split(",") : 0];
  }));
}

/** @param {string} text */
function floorsFromText(text) {
  let most = null;
  return split(text, ";").map((part) => {
    const floor = floorFromText(part, most);
    if (Number.isFinite(floor.h?.[1])) most = floor.h[1];
    return floor;
  });
}

/**
 * @param {unknown} line @returns {import("./run-log.js?v=24").RunHistory | null} null when it is not such a line
 */
export function historyFromLine(line) {
  if (typeof line !== "string" || line.length > MAX_LINE_CHARS || !LINE.test(line)) return null;
  const [version, deck, lost, belt, acts, floors, ...more] = line.split("|");
  if (version !== VERSION || floors === undefined || more.length > 0) return null;
  return historyFrom({
    d: split(deck, ";").map((row) => rowFromText(row, 2)),
    l: split(lost, ";").map((row) => rowFromText(row, -1)),
    p: split(belt, ",").map(valueOf),
    a: split(acts, ","),
    f: floorsFromText(floors),
  });
}
