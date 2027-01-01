// run-page-view.js
// =========================================================================
// The parts of the run page both looks share: the deck in pickup order, in
// piles, or the cards it lost on the way, the panel that opens over a card
// or a floor, the older/newer arrows and the strip that says a link was made.
// Pure: model in, HTML out. Styles: lib/run-page.css (rp-*).
// =========================================================================

import { cardImg } from "./card-faces.js?v=20";

/** @param {unknown} text */
const esc = (text) => String(text ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;

/** @typedef {import("./run-page-model.js?v=30").CardEntry} CardEntry */
/** @typedef {import("./run-page-model.js?v=30").LostEntry} LostEntry */
/** @typedef {"order"|"piles"|"lost"} DeckView */

/** The card's picture with what was put on it: the enchantment's own icon where the game has it. @param {CardEntry} card */
export function cardFace(card) {
  if (!card.src) return `<span class="rp-card-blank">${esc(card.label)}</span>`;
  const mark = card.enchant?.src ? `<img class="rp-card-enchant" src="${esc(card.enchant.src)}" alt="" width="28" height="28" loading="lazy" decoding="async" draggable="false">` : "";
  return `${cardImg(card)}${mark}`;
}

/** @param {CardEntry} card @param {string} peek */
function cardTile(card, peek) {
  const copies = card.count && card.count > 1 ? card.count : 0;
  const spoken = [card.label, copies ? `${copies} copies` : "", card.line || card.rows.map((r) => `${r.label.toLowerCase()} ${r.value}`).join(" · ")].filter(Boolean).join(", ");
  return `
    <li class="rp-card${copies ? " is-pile" : ""}">
      <button class="rp-card-btn" type="button" data-peek="${esc(peek)}" aria-label="${esc(spoken)}">
        <span class="rp-card-face">${cardFace(card)}</span>
        ${copies ? `<span class="rp-card-count" aria-hidden="true">×${copies}</span>` : ""}
      </button>
    </li>`;
}

/** A lost card with its words beside it: which one, when it left, and what it became. @param {LostEntry} card @param {string} peek */
function lostTile(card, peek) {
  const spoken = [card.label, card.count > 1 ? `${card.count} copies` : "", `lost on ${card.leftOn.toLowerCase()}`, card.became].filter(Boolean).join(", ");
  return `
    <li>
      <button class="rp-lost-btn" type="button" data-peek="${esc(peek)}" aria-label="${esc(spoken)}">
        <span class="rp-card-face">${cardFace(card)}</span>
        <span class="rp-lost-say"><b>${esc(card.label)}${card.count > 1 ? ` ×${card.count}` : ""}</b><span>${esc(card.leftOn)}</span>${card.became ? `<span>${esc(card.became)}</span>` : ""}</span>
      </button>
    </li>`;
}

/**
 * The list alone, so the switch can swap it.
 * @param {import("./run-page-model.js?v=30").RunPage} page @param {DeckView} view @param {string} [peek] what the panels' keys start with
 */
export function deckListHtml(page, view, peek = "") {
  if (view === "lost") return `<ul class="rp-lost">${page.lostStacks.map((card, i) => lostTile(card, `${peek}lost:${i}`)).join("")}</ul>`;
  const cards = view === "piles" ? page.stacks : page.deck;
  return `<ul class="rp-deck" data-rp-deck="${view}">${cards.map((card, i) => cardTile(card, `${peek}${view === "piles" ? "pile" : "card"}:${i}`)).join("")}</ul>`;
}

/** What the list is called over it, and how many cards are in it. @param {import("./run-page-model.js?v=30").RunPage} page @param {DeckView} view */
export const deckHead = (page, view) => (view === "lost"
  ? { title: "Lost", count: plural(page.lost.length, "card") }
  : { title: "Final deck", count: plural(page.deck.length, "card") });

/** Pickup order, piles, or what left the deck, for the deck's own heading. @param {import("./run-page-model.js?v=30").RunPage} page @param {DeckView} view */
export function deckSwitchHtml(page, view) {
  const tab = (id, label) => `<button type="button" data-rp-view="${id}" aria-pressed="${view === id}">${label}</button>`;
  return `<div class="rp rp-switch" role="group" aria-label="Show the deck">${tab("order", "Pickup order")}${tab("piles", "Stacked")}${page.lost.length > 0 ? tab("lost", "Lost") : ""}</div>`;
}

/** @param {import("./run-page-model.js?v=30").RunPage} page @param {DeckView} view */
export function deckHtml(page, view) {
  if (!page.deck.length) return "";
  return `
    <div class="rp">
      <div data-rp-deck-slot>${deckListHtml(page, view)}</div>
      ${page.hasHistory ? "" : '<p class="rp-note">HP, potions and enchantments come from the save file. Open SpireVault once on the computer this run was played on to fill them in.</p>'}
    </div>`;
}

/** @param {import("./run-page-model.js?v=30").Row} row */
function rowHtml(row) {
  const items = (row.items ?? []).filter((item) => item.src);
  const icons = items.length ? `<span class="rp-peek-icons">${items.map((item) => `<img src="${esc(item.src)}" alt="" width="26" height="26" decoding="async">`).join("")}</span>` : "";
  return `<div${row.tone ? ` data-tone="${row.tone}"` : ""}><dt>${esc(row.label)}</dt><dd>${icons}<span>${esc(row.value)}</span></dd></div>`;
}

/** Said over the group a floor's card stands in (run-floor.js), so not again over the card. */
const SAID_ALREADY = new Set(["took", "passed", "upgraded", "removed"]);

/** What there is to say of a card whose picture is under the pointer: never its name or the picture again. @param {any} card @returns {string} "" for nothing */
function besideCardHtml(card) {
  const sub = SAID_ALREADY.has(card.mark) ? "" : card.sub;
  const unsaid = card.aside ?? card.rows;
  const rows = unsaid?.length ? `<dl>${unsaid.map(rowHtml).join("")}</dl>` : "";
  return sub || rows ? `<div class="rp-peek-text is-beside-card">${sub ? `<p class="rp-peek-sub">${esc(sub)}</p>` : ""}${rows}</div>` : "";
}

/**
 * What opens over a card, a relic or a floor.
 * @param {any} entry a CardEntry, a FloorEntry, or { title, sub, icon, say }
 * @param {{ isCardShown?: boolean }} [options] whether the card itself is in full view beside the panel
 * @returns {string} "" when there is nothing to add
 */
export function peekHtml(entry, { isCardShown = false } = {}) {
  const isCard = typeof entry.label === "string";
  if (isCard && isCardShown) return besideCardHtml(entry);
  const title = isCard ? entry.label : entry.title;
  const sub = entry.sub || (isCard && entry.count > 1 ? `${entry.count} copies` : "");
  const art = isCard && (entry.large || entry.src) ? `<img class="rp-peek-art" src="${esc(entry.large || entry.src)}" alt="" width="410" height="512" decoding="async">` : "";
  const icon = entry.icon ? `<img class="rp-peek-icon" src="${esc(entry.icon)}" alt="" width="64" height="64" decoding="async">` : "";
  const say = entry.say ? `<p class="rp-peek-say">${esc(entry.say)}</p>` : "";
  const rows = entry.rows?.length ? `<dl>${entry.rows.map(rowHtml).join("")}</dl>` : "";
  // A card's face already has its name: with nothing else to say, the face is the panel.
  const isJustArt = art !== "" && !sub && !say && !rows;
  return `${art}${icon}<div class="rp-peek-text${isJustArt ? " is-on-art" : ""}"><p class="rp-peek-title">${esc(title)}</p>${sub ? `<p class="rp-peek-sub">${esc(sub)}</p>` : ""}${say}${rows}</div>`;
}

const ARROW = (d) => `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`;

/** @param {{ index: number, total: number }} place where the run stands, newest first; empty when there is nowhere to go */
export function navHtml({ index, total }) {
  if (total < 2 || index < 0) return "";
  return `
    <button type="button" data-rp-step="newer"${index <= 0 ? " disabled" : ""} aria-label="Previous run (newer)" title="Previous run, newer (left arrow key)">${ARROW("m15 5-7 7 7 7")}</button>
    <span class="rp-nav-place"><b>${index + 1}</b> of ${total}</span>
    <button type="button" data-rp-step="older"${index >= total - 1 ? " disabled" : ""} aria-label="Next run (older)" title="Next run, older (right arrow key)">${ARROW("m9 5 7 7-7 7")}</button>`;
}

const SHARE_TROUBLE = Object.freeze({
  blocked: "Sharing runs is turned off for this account.",
  wait: "That was a lot of links at once. Try again in a few minutes.",
  tomorrow: "That's all the links for today. Try again tomorrow.",
  full: "You've reached the most links one player can have. Stop sharing an older run to make room.",
  failed: "The link couldn't be made. Check your connection and try again.",
});

/**
 * The strip above the run page's buttons.
 * @param {{ state: "making" } | { state: "ready", url: string, copied?: boolean, stopFailed?: boolean } | { state: "signin" } | { state: "sample", canSignIn: boolean } | { state: "stopped" } | { state: "trouble", reason: string }} share
 */
export function shareHtml(share) {
  if (share.state === "making") return '<p class="rp-share-say">Making the link…</p>';
  if (share.state === "signin") {
    return '<p class="rp-share-say"><b>Sign in with Steam to share this run.</b> You get a link that opens for anyone, and you can stop it whenever you like. It never shows your name.</p><button type="button" class="rp-btn rp-btn--main" data-rp-share="signin">Sign in with Steam</button>';
  }
  if (share.state === "sample") {
    const say = '<b>No link was copied: this is a sample run, not one of yours.</b>';
    return share.canSignIn
      ? `<p class="rp-share-say">${say} Sign in with Steam to get your own runs back, or bring in your saves.</p><div class="rp-share-row is-choice"><button type="button" class="rp-btn rp-btn--main" data-rp-share="signin">Sign in with Steam</button><button type="button" class="rp-btn" data-rp-share="import">Bring in my saves</button></div>`
      : `<p class="rp-share-say">${say} Bring in your saves and you can share those.</p><button type="button" class="rp-btn rp-btn--main" data-rp-share="import">Bring in my saves</button>`;
  }
  if (share.state === "stopped") return '<p class="rp-share-say"><b>Sharing stopped.</b> The old link no longer opens.</p>';
  if (share.state === "trouble") return `<p class="rp-share-say">${esc(SHARE_TROUBLE[share.reason] ?? SHARE_TROUBLE.failed)}</p>`;
  const say = share.stopFailed ? "<b>Sharing didn't stop.</b> The link still opens. Check your connection and try again."
    : share.copied === false
    ? "<b>Your browser didn't let us copy it.</b> Select the link and copy it from here."
    : share.copied ? "<b>Link copied.</b> Anyone with it can see this run, without your name." : "<b>You shared this run.</b> Anyone with the link can see it.";
  return `
    <p class="rp-share-say">${say}</p>
    <div class="rp-share-row${share.copied === false ? " is-needed" : ""}">
      <input type="text" readonly value="${esc(share.url)}" aria-label="Link to this run" data-rp-share="field">
      <button type="button" class="rp-btn" data-rp-share="stop">Stop sharing</button>
    </div>`;
}

/** Under someone else's run: what this place is, for people who never saw it. @param {string} gameTitle the game the run is from */
export const sharedPitchHtml = (gameTitle) => `<p class="rp-share-say"><b>SpireVault keeps every run you play in ${esc(gameTitle)}.</b> Paths, decks and stats, free in your browser.</p>`;

/** The body of a shared run that will not open. @param {"gone"|"failed"} reason */
export function sharedTroubleHtml(reason) {
  const isGone = reason === "gone";
  return `
    <div class="rp rp-gone">
      <h3>${isGone ? "This run isn't shared anymore" : "The run didn't load"}</h3>
      <p>${isGone ? "The player stopped sharing it, or the link is missing a letter." : "The connection dropped on the way. Try once more."}</p>
      <div>${isGone ? "" : '<button type="button" class="rp-btn rp-btn--main" data-rp-shared="retry">Try again</button>'}<button type="button" class="rp-btn${isGone ? " rp-btn--main" : ""}" data-rp-shared="own">See your own runs</button></div>
    </div>`;
}
