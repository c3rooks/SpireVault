// run-page-fit.js
// =========================================================================
// How large the run page's cards are drawn on a computer, so a whole run fits
// in the window: the deck fills its width with the largest cards that leave
// every row in view, and the lost cards do the same beside their words. A
// card is never drawn too small to read; then the page scrolls instead.
// Pure: sizes in, sizes out. lib/run-page.js measures and applies them.
// Checked by Web/scripts/verify-run-page.mjs.
// =========================================================================

/** A card picture's height over its width. */
const CARD_RATIO = 256 / 205;
/** Shared with .is-fitted in run-page.css. */
const DECK_GAP = Object.freeze({ x: 8, y: 10 });
const DECK_CARD = Object.freeze({ min: 54, max: 104 });
const LOST_GAP = Object.freeze({ x: 20, y: 12 });
const LOST_CARD = Object.freeze({ min: 62, max: 134 });
const LOST_COLUMNS = Object.freeze([3, 4]);
/** Between a lost card and its words, and the least those words take. */
const LOST_WORDS = Object.freeze({ gap: 14, width: 128 });

/**
 * @param {{ count: number, width: number, room: number }} place the cards, the row's width and the height there is
 * @returns {number|null} cards in a row; null when they only fit too small to read
 */
export function deckFit({ count, width, room }) {
  if (count < 1) return null;
  const most = Math.floor((width + DECK_GAP.x) / (DECK_CARD.min + DECK_GAP.x));
  // Each column more makes the cards smaller, so the first that fits has the largest.
  for (let columns = Math.ceil((width + DECK_GAP.x) / (DECK_CARD.max + DECK_GAP.x)); columns <= most; columns += 1) {
    const card = (width + DECK_GAP.x) / columns - DECK_GAP.x;
    const rows = Math.ceil(count / columns);
    if (rows * card * CARD_RATIO + (rows - 1) * DECK_GAP.y <= room) return columns;
  }
  return null;
}

/**
 * @param {{ count: number, width: number, room: number }} place
 * @returns {{ columns: number, card: number }} the card's width in px, at its smallest when the list has to scroll
 */
export function lostFit({ count, width, room }) {
  const fits = LOST_COLUMNS.map((columns) => {
    const rows = Math.ceil(count / columns);
    const beside = (width - (columns - 1) * LOST_GAP.x) / columns - LOST_WORDS.gap - LOST_WORDS.width;
    const tall = (room - (rows - 1) * LOST_GAP.y) / rows / CARD_RATIO;
    return { columns, card: Math.floor(Math.min(LOST_CARD.max, beside, tall)) };
  });
  const best = fits.reduce((a, b) => (b.card > a.card ? b : a));
  return best.card >= LOST_CARD.min ? best : { columns: LOST_COLUMNS[LOST_COLUMNS.length - 1], card: LOST_CARD.min };
}
