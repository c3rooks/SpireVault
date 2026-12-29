// sts1-climber.js
// =========================================================================
// The climber whose painting heads the first game's pages. The player picks
// one with the game's own character buttons; until they do, it is the climber
// of their newest run. Remembered on this device.
// =========================================================================

import { GAMES, gameKey } from "./game.js?v=14";

const STORAGE_CLIMBER = gameKey("vault.web.banner.climber", 1);
const ROSTER = GAMES[1].roster;

/** @type {string | null | undefined} undefined until read */
let picked;

/** @param {unknown} value @returns {string | null} */
const known = (value) => {
  const key = String(value ?? "").toLowerCase();
  return ROSTER.includes(key) ? key : null;
};

/** What the player picked before, if anything. */
function savedClimber() {
  try { return known(window.localStorage.getItem(STORAGE_CLIMBER)); } catch { return null; }
}

/**
 * @param {ReadonlyArray<{ character?: string }>} byDateDesc the runs, newest first
 * @returns {string} a climber of the first game
 */
export function bannerClimber(byDateDesc) {
  if (picked === undefined) picked = savedClimber();
  return picked ?? known(byDateDesc[0]?.character) ?? ROSTER[0];
}

/** @param {string} key @returns {boolean} whether the banner changes */
export function pickBannerClimber(key) {
  const climber = known(key);
  if (!climber || climber === picked) return false;
  picked = climber;
  try { window.localStorage.setItem(STORAGE_CLIMBER, climber); } catch { /* private mode: for this visit */ }
  return true;
}

/**
 * The game's stone character buttons, one per climber.
 * @param {string} current @param {(key: string) => string} nameOf
 */
export function climberButtonsHtml(current, nameOf) {
  const buttons = ROSTER.map((key) => `<button type="button" data-banner-climber="${key}" aria-pressed="${key === current}" title="${nameOf(key)}" aria-label="${nameOf(key)}"><img src="/assets/sts1/buttons/${key}.webp" width="200" height="200" alt="" draggable="false"></button>`).join("");
  return `<div class="banner-climbers" role="group" aria-label="Climber on the banner">${buttons}</div>`;
}
