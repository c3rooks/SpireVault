// linked-saves.js
// =========================================================================
// Which game a picked folder holds. Each game remembers its own save folder,
// so picking the other game's folder must not take this one's place.
//
// Web/scripts/verify-game-shelves.mjs loads it into Node.
// =========================================================================

import { GAME } from "./game.js?v=14";
import { isSts1Save } from "./sts1-run-parser.js?v=14";

/** Files looked at before deciding: a folder of saves is all one game, or the two side by side. */
const LOOKED_AT = 12;
const RUN_FILE = /\.run$/i;
/** A run file is about 10 KB; anything this big is not one. */
const LARGEST_RUN = 2_000_000;

/** @param {{ text(): Promise<string> }} file @returns {Promise<1 | 2 | null>} null when it is no run */
async function gameOfFile(file) {
  try {
    return isSts1Save(JSON.parse(await file.text())) ? 1 : 2;
  } catch {
    return null; // a damaged file says nothing about its folder
  }
}

/**
 * The game these files are from: `here` as soon as one of them is, or when
 * nothing in them says.
 * @param {Iterable<File>} files @param {import("./game.js").GameNumber} [here]
 * @returns {Promise<import("./game.js").GameNumber>}
 */
export async function gameOfFiles(files, here = GAME) {
  const saves = [...files].filter((file) => RUN_FILE.test(file.name) && file.size <= LARGEST_RUN);
  const step = Math.max(1, Math.floor(saves.length / LOOKED_AT));
  const sample = saves.filter((_, i) => i % step === 0).slice(0, LOOKED_AT);
  const games = (await Promise.all(sample.map(gameOfFile))).filter((game) => game !== null);
  return games.length === 0 || games.includes(here) ? here : games[0];
}
