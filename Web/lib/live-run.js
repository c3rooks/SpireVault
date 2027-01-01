// The run in progress on Overview: the "Climbing now" strip, its run view,
// the run-over recap, and the tab title while a run is live.
//
// Fed by SpireVault Sync (the browser extension reads the game's live save).
// script.js calls start() once, puts hostHtml() at the top of Overview and
// calls paint() after each Overview render; the extension's updates arrive
// through show() / ended() / clear(). Nothing here leaves the browser.

import {
  sanitizeLiveSave, mapModel, historyLines, rankText, localPlayerIndex, withPlayerIds,
  actName, bossSlug, ancientSlug, clock, agoText, PAUSED_AFTER_MS,
} from "/lib/live-run-model.js?v=2";
import { stripHtml, recapHtml, bossArt } from "/lib/live-run-view.js?v=5";

const STYLESHEET = "/lib/live-run.css?v=5";
const STORAGE_OPEN = "vault.live.open.v1";
/** "0" when the player turned the run-in-progress strip off in Settings. */
const STORAGE_ENABLED = "vault.live.enabled.v1";
const TICK_MS = 5_000;

/** @type {null | {
 *   parse: (raw: any, ownerIds: string[]) => any, runs: () => any[], steamId: () => string, isLadder: (run: any) => boolean,
 *   deck: (deckAtEnd: string[]) => any[], relic: (id: string) => { label: string, src: string | null },
 *   potion: (id: string) => { label: string, src: string | null }, bossName: (slug: string) => string,
 *   killerName: (id: string) => string, portrait: (character: string) => string, charName: (character: string) => string,
 *   ascText: (run: any) => string, fate: (run: any) => string, playTime: (seconds: number) => string,
 *   openRun: (run: any) => void, share: (run: any) => void, onAppear: () => void,
 * }} */
let deps = null;
/** @type {null | { raw: any, run: any, savedAt: number, ownerIds: string[] }} */
let live = null;
/** @type {null | { run: any, at: number }} */
let recap = null;
let baseTitle = "";
let isOpen = false;
/** What the host last got, so an unchanged strip is left alone. */
let lastHtml = "";
/** @type {Element | null} */
let lastHost = null;
/** The floor the open map last centred on. */
let lastYouAt = "";
let mapJustOpened = false;

function storageGet(k) { try { return sessionStorage.getItem(k); } catch { return null; } }
function storageSet(k, v) { try { sessionStorage.setItem(k, v); } catch { /* private mode */ } }

function addStylesheet() {
  if (document.querySelector("link[data-lr-styles]")) return;
  const link = document.createElement("link");
  link.rel = "stylesheet";
  link.href = STYLESHEET;
  link.setAttribute("data-lr-styles", "");
  document.head.append(link);
}

/** The strip's data, from the sanitized save and the parsed run. */
function liveModel(now) {
  const { raw, run, savedAt } = live;
  const you = localPlayerIndex(raw, live.ownerIds);
  const player = raw.players?.[you] || {};
  const actIndex = Number.isInteger(raw.current_act_index) ? raw.current_act_index : 0;
  const act = raw.acts?.[actIndex];
  const bossId = act?.rooms?.boss_id;
  const boss = bossId ? { label: deps.bossName(bossSlug(bossId)), src: bossArt(bossSlug(bossId)) } : null;
  const character = run.character || "";
  const charName = deps.charName(character);
  const potions = (Array.isArray(player.potions) ? player.potions : [])
    .filter((p) => typeof p?.id === "string")
    .sort((a, b) => (a.slot_index ?? 0) - (b.slot_index ?? 0))
    .map((p) => deps.potion(p.id));
  const isPaused = now - savedAt > PAUSED_AFTER_MS;
  const mode = String(run.gameMode || "").toLowerCase();
  const party = (raw.players || []).length > 1
    ? raw.players.map((p, i) => {
        const ch = String(p?.character_id || "").replace(/^CHARACTER\./i, "").toLowerCase();
        return { charName: deps.charName(ch), portraitHtml: deps.portrait(ch), hp: Number(p?.current_hp) || 0, maxHp: Number(p?.max_hp) || 0, isYou: i === you };
      })
    : [];
  return {
    state: isPaused ? "paused" : "live",
    charKey: character,
    charName,
    portraitHtml: deps.portrait(character),
    ascLabel: deps.ascText(run),
    modeLabel: mode && mode !== "standard" ? `${mode[0].toUpperCase()}${mode.slice(1)} run` : "",
    actNumber: actIndex + 1,
    actName: actName(act?.id),
    floor: run.floorReached || 0,
    hp: Number(player.current_hp) || 0,
    maxHp: Number(player.max_hp) || 0,
    gold: Number(player.gold) || 0,
    potions,
    potionSlots: Math.max(potions.length, Number(player.max_potion_slot_count) || 0),
    relics: (run.relics || []).map((id) => deps.relic(id)),
    deck: deps.deck(run.deckAtEnd || []),
    deckCount: (run.deckAtEnd || []).length,
    clock: clock(raw.run_time),
    agoText: agoText(now - savedAt),
    boss,
    map: mapModel(raw),
    mapExtras: {
      climber: String(character || "").toLowerCase(),
      ancient: ancientSlug(act?.rooms?.ancient_id),
      bossSrc: boss?.src ?? null,
    },
    party,
    lines: historyLines(deps.runs(), {
      character, charName, act: actIndex + 1, isLadder: deps.isLadder, killerName: deps.killerName,
    }),
  };
}

function recapModel(now) {
  const run = recap.run;
  const charName = deps.charName(run.character || "");
  const tone = run.won === true ? "win" : run.wasAbandoned === true ? "abandoned" : "loss";
  const time = Number.isFinite(run.playTimeSeconds) && run.playTimeSeconds > 0 ? deps.playTime(run.playTimeSeconds) : "";
  return {
    tone,
    charKey: run.character || "",
    charName,
    portraitHtml: deps.portrait(run.character || ""),
    headline: deps.fate(run),
    sub: [charName, deps.ascText(run), time].filter(Boolean).join(" · "),
    facts: [rankText(run, deps.runs(), { charName, isLadder: deps.isLadder })],
    agoText: agoText(now - recap.at),
    runId: String(run.id || ""),
  };
}

function setTitle() {
  if (!baseTitle) baseTitle = document.title;
  const now = Date.now();
  if (live && now - live.savedAt <= PAUSED_AFTER_MS) {
    const p = live.raw.players?.[localPlayerIndex(live.raw, live.ownerIds)] || {};
    document.title = `Floor ${live.run.floorReached || 0} · ${Number(p.current_hp) || 0}/${Number(p.max_hp) || 0} HP · SpireVault`;
  } else if (document.title !== baseTitle && /· SpireVault$/.test(document.title) && /^Floor \d+/.test(document.title)) {
    document.title = baseTitle;
  }
}

/** The markup that goes at the top of Overview, or "" when there is no run to show. */
export function hostHtml() {
  return isEnabled() && (live || recap) ? '<div class="lr-host" data-live-run></div>' : "";
}

/** Whether the strip shows at all (Settings, "The run you're on"). On unless turned off. */
export function isEnabled() {
  try { return localStorage.getItem(STORAGE_ENABLED) !== "0"; } catch { return true; }
}

/** Turns the strip on or off for this browser; off also forgets the run on screen. */
export function setEnabled(isOn) {
  try {
    if (isOn) localStorage.removeItem(STORAGE_ENABLED);
    else localStorage.setItem(STORAGE_ENABLED, "0");
  } catch { /* storage blocked: the choice lasts this visit */ }
  if (!isOn) clear();
}

/**
 * Makes `from`'s children match `to`'s, touching only what differs. Rebuilding
 * the strip with innerHTML on every save and every 5 s tick re-created its
 * pictures and the map, so the strip flashed and the open map jumped back to
 * "you are here" while the player was looking at it.
 * @param {Node} from @param {Node} to
 */
function morphChildren(from, to) {
  const have = [...from.childNodes];
  const want = [...to.childNodes];
  want.forEach((node, i) => {
    const old = have[i];
    if (!old) { from.appendChild(node.cloneNode(true)); return; }
    if (old.nodeType !== node.nodeType || old.nodeName !== node.nodeName) { from.replaceChild(node.cloneNode(true), old); return; }
    if (node.nodeType !== Node.ELEMENT_NODE) {
      if (old.nodeValue !== node.nodeValue) old.nodeValue = node.nodeValue;
      return;
    }
    const el = /** @type {Element} */ (old);
    const next = /** @type {Element} */ (node);
    for (const { name } of [...el.attributes]) if (!next.hasAttribute(name)) el.removeAttribute(name);
    for (const { name, value } of [...next.attributes]) if (el.getAttribute(name) !== value) el.setAttribute(name, value);
    morphChildren(el, next);
  });
  for (let i = have.length - 1; i >= want.length; i--) from.removeChild(have[i]);
}

/** The strip's markup into the host, changing only what changed. */
function morph(host, html) {
  if (html === lastHtml && host === lastHost) return false;
  const template = document.createElement("template");
  template.innerHTML = html;
  morphChildren(host, template.content);
  lastHtml = html;
  lastHost = host;
  return true;
}

/** Fills the host on Overview, if it is on the page. */
export function paint() {
  if (!deps) return;
  setTitle();
  const host = document.querySelector("[data-live-run]");
  if (!host) return;
  const now = Date.now();
  let html = "";
  if (live) html = stripHtml(liveModel(now), { expanded: isOpen, now });
  else if (recap) html = recapHtml(recapModel(now));
  const isNewHost = host !== lastHost;
  morph(host, html);
  // Bring "you are here" into view when the map opens or you reach a new
  // room, not on every save: the player may be scrolling the map.
  const youAt = isOpen && live ? `${live.run.floorReached || 0}` : "";
  if (youAt && (youAt !== lastYouAt || isNewHost || mapJustOpened)) scrollMapToYou(host);
  lastYouAt = youAt;
  mapJustOpened = false;
}

/** On the tall phone map, bring "you are here" into view. */
function scrollMapToYou(host) {
  const box = host.querySelector("[data-lr-map]");
  const you = box?.querySelector(".lr-map-up .lr-node.is-current");
  if (!box || !you || box.scrollHeight <= box.clientHeight) return;
  const top = you.getBoundingClientRect().top - box.getBoundingClientRect().top + box.scrollTop;
  box.scrollTop = Math.max(0, top - box.clientHeight / 2);
}

function update() {
  const host = document.querySelector("[data-live-run]");
  if (host) paint();
  else if (live || recap) deps.onAppear();
  else setTitle();
}

/**
 * A new version of the live save arrived.
 * @param {any} rawSave the parsed save, as the game wrote it
 * @param {{ savedAt: number, owner?: string }} options when the game wrote it (ms), and the Steam ID of the account folder it came from
 */
export function show(rawSave, { savedAt, owner = "" }) {
  if (!deps) return false;
  const raw = sanitizeLiveSave(rawSave);
  if (!raw) return false;
  // Whose save: the account folder the extension read, then the signed-in Steam ID.
  const ownerIds = [...new Set([owner, deps.steamId()].filter((id) => typeof id === "string" && id))];
  let run;
  try { run = deps.parse(withPlayerIds(raw), ownerIds); } catch { run = null; }
  if (!run) return false;
  addStylesheet();
  live = { raw, run, savedAt: Number(savedAt) || Date.now(), ownerIds };
  recap = null;
  update();
  return true;
}

/** The run finished: the strip becomes its recap. */
export function ended(run) {
  if (!deps || !run) return;
  addStylesheet();
  live = null;
  recap = { run, at: Date.now() };
  update();
}

/**
 * The run finished and its .run file has been taken in: recap it from the
 * app's own copy, which carries what ended it. Returns false when that run
 * is not among the loaded runs yet.
 * @param {string} runId
 */
export function endedById(runId) {
  if (!deps || !runId) return false;
  const run = deps.runs().find((r) => String(r?.id) === String(runId));
  if (!run) return false;
  ended(run);
  return true;
}

/** No run in progress any more and nothing to recap. */
export function clear() {
  live = null;
  recap = null;
  update();
}

/** For checks: what is showing. */
export function snapshot() {
  return { live: Boolean(live), recap: Boolean(recap), open: isOpen, title: document.title };
}

function onClick(event) {
  const target = event.target instanceof Element ? event.target : null;
  if (!target || !target.closest("[data-live-run]")) return;
  if (target.closest("[data-lr-toggle]")) {
    isOpen = !isOpen;
    mapJustOpened = isOpen;
    storageSet(STORAGE_OPEN, isOpen ? "1" : "0");
    paint();
  } else if (target.closest("[data-lr-dismiss]")) {
    recap = null;
    update();
    deps.onAppear();
  } else if (target.closest("[data-lr-open]") && recap) {
    deps.openRun(recap.run);
  } else if (target.closest("[data-lr-share]") && recap) {
    deps.share(recap.run);
  }
}

/** Called once by script.js at boot. */
export function start(options) {
  if (deps) return;
  deps = options;
  isOpen = storageGet(STORAGE_OPEN) === "1";
  document.addEventListener("click", onClick);
  // "saved 12 s ago" and the paused state should not stand still.
  setInterval(() => { if (live || recap) paint(); }, TICK_MS);
}
