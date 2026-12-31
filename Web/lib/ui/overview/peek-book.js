// What the hover panel says for the things the newer Overview widgets draw.
// A widget notes an entry under a key when it draws ("nemesis:foe:0") and
// puts the key on the element as `data-peek`; index.js looks it up when the
// pointer, the keyboard or a tap asks. Keys carry the widget's own key, so two
// copies of one widget never answer for each other.

/** @type {Map<string, any>} */
const book = new Map();

/**
 * @param {string} key @param {any} entry  what run-page-view.js `peekHtml` draws
 * @returns {string} the key, for `data-peek`
 */
export function notePeek(key, entry) {
  book.set(key, entry);
  return key;
}

/** @param {string} key @returns {any|null} */
export function peekEntry(key) {
  return book.get(key) ?? null;
}
