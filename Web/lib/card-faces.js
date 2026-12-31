// card-faces.js
// =========================================================================
// Which file to show for a card picture. Both games' cards come in two sizes,
// 205 x 256 and 410 x 512, and each screen gets the one that fits it: the
// small one is soft on a retina screen, and the large one breaks up when a
// screen with one pixel per point (Safari most of all) has to shrink it.
// Shared by the run page and the Overview's widgets, in both looks.
// =========================================================================

import { hdCardSrc } from "./card-art-hd.js?v=26";

/** @param {unknown} text */
const esc = (text) => String(text ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** Drawn by scripts/build-sts1-cards.mjs. */
const SMALL_ONE = "/assets/sts1/cards-small-v1";

/** @typedef {{ src: string|null, large: string|null }} CardFaces */

/**
 * Both sizes of a card picture. `large` is `src` when a card has only one.
 * @param {string|null} src  from script.js cardImageSrc()
 * @returns {CardFaces}
 */
export function cardFaces(src) {
  // The first game's card folder holds the large ones.
  const one = /\/sts1\/cards\/([^/?]+\.webp)(?:\?.*)?$/.exec(src ?? "");
  if (one) return { src: `${SMALL_ONE}/${one[1]}`, large: src };
  return { src, large: hdCardSrc(src) };
}

/**
 * The address part of a card's <img>, for markup that needs its own classes.
 * @param {{ src: string|null, large?: string|null }} card
 * @returns {string} src="…" srcset="…"
 */
export function cardSources({ src, large }) {
  return `src="${esc(src)}"${large && large !== src ? ` srcset="${esc(src)} 1x, ${esc(large)} 2x"` : ""}`;
}

/**
 * @param {{ src: string|null, large?: string|null }} card
 * @param {string} [alt]
 * @returns {string} "" when the card has no picture
 */
export function cardImg({ src, large }, alt = "") {
  if (!src) return "";
  return `<img ${cardSources({ src, large })} alt="${esc(alt)}" width="205" height="256" loading="lazy" decoding="async" draggable="false">`;
}
