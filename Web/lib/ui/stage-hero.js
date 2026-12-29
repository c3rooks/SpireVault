// The first game's header scenery: the character-select painting of the
// climber the player picked (lib/sts1-climber.js), fading into that
// painting's own dark. It stands where Slay the Spire 2's dealt scenes and
// their duel do; the tower and the torches stay in front of it.
// Styles: styles/src/surfaces/first-game.css.

import { esc } from "./html.js?v=1";

/** @param {{ climber: string }} hero @returns {string} */
export function heroHtml(hero) {
  const climber = esc(hero.climber);
  return `
      <div class="v-hero" data-hero="${climber}" aria-hidden="true">
        <img src="/assets/sts1/paintings/${climber}.webp" width="1600" height="1000" alt="" decoding="async" draggable="false">
        <span class="v-hero-veil"></span>
      </div>`;
}
