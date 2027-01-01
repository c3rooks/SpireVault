// The "Climbing now" strip on Overview, its expanded run view, the act map
// and the run-over recap. HTML strings only; every name and number from the
// save passes through esc(). Styles: lib/live-run.css (both looks).

/** The game's own map pictures (scripts/build-map-icons.mjs, and build-boss-map-art.mjs for the bosses). */
const MAP_ART = "/assets/sts2/map-game";
const ART_VERSION = "v1";
const ROOM_ART = new Set(["monster", "elite", "rest", "shop", "chest", "unknown"]);
const ANCIENTS = new Set(["neow", "darv", "nonupeipe", "orobas", "pael", "tanx", "tezcatara", "vakuu", "zlatir"]);
const CLIMBERS = new Set(["ironclad", "silent", "defect", "regent", "necrobinder", "fool"]);
const BOSSES = new Set([
  "aeonglass", "ceremonial_beast", "doormaker", "kaiser_crab", "knowledge_demon", "lagavulin_matriarch", "queen",
  "soul_fysh", "test_subject", "the_insatiable", "the_kin", "vantom", "waterfall_giant",
]);
const art = (name) => `${MAP_ART}/${name}-${ART_VERSION}.webp`;
/** The boss's drawing on the game's map, or null for one newer than this app. @param {string} slug "the_kin" */
export const bossArt = (slug) => (BOSSES.has(slug) ? art(`boss-${slug}`) : null);

export function esc(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

const NODE_NAMES = Object.freeze({
  monster: "Enemy", elite: "Elite", rest: "Rest site", shop: "Merchant", chest: "Treasure", unknown: "Unknown", boss: "Boss", start: "Ancient",
});

/**
 * Map geometry per orientation: across (desktop, start on the left), up (phone,
 * start at the bottom, like the game) or line (phone, an act that is one road).
 * gap: bare parchment between one row's pictures and the next, the same all the
 * way from the ancient to the boss. edge: the least of it round the outside.
 * room: the inked middle of a room's picture, which is drawn icon wide.
 */
const LAYOUT = Object.freeze({
  across: { gap: 36, lane: 50, edge: 14, icon: 36, room: 22, boss: 72, start: 54 },
  up: { gap: 30, lane: 50, edge: 14, icon: 36, room: 22, boss: 72, start: 54 },
  line: { gap: 30, lane: 46, edge: 10, icon: 36, room: 22, boss: 64, start: 50 },
});
/** Your pin: the game's 49 x 64 picture, never drawn larger than that at 2x. lift: how far it bobs. */
const PIN = Object.freeze({ width: 19, height: 25, lift: 3 });
/** From one dot of a path to the next: the stroke-dasharray of .lr-edge in lib/live-run.css. */
const DOTS = Object.freeze({ ahead: 8.1, walked: 6.6 });
/** Between a picture and the first dot. */
const DOT_ROOM = 4;
/** The circle round a room you entered: how large its picture is drawn, and how much of that is ring. */
const RING = Object.freeze({ scale: 1.65, ink: 0.62 });
/** Rooms in a full act. A shorter one spreads over the same width, so its rooms are not blown up. */
const FULL_ACT = 17;
/** An act this narrow and this short fits across a phone. */
const LINE = Object.freeze({ lanes: 2, rooms: 9 });

/** The lanes of the map that have a room: a Blitz act uses one of its seven. @param {any} map */
function lanesOf(map) {
  const cols = map.nodes.map((n) => n.col);
  const first = Math.min(...cols);
  return { first, count: Math.max(...cols) - first + 1 };
}

/** From the middle of a room to the tip of the pin over it: clear of the ancient's or the boss's ink. @param {string} kind @param {any} g */
const pinOffset = (kind, g) => (kind === "boss" || kind === "start" ? g[kind] * 0.47 : g.icon / 2);

/**
 * Where everything stands. Along the road each picture is the same distance
 * from the next, whatever its size; across it, the lanes are in the middle.
 * @param {any} map @param {"across" | "up" | "line"} orientation
 */
function boardOf(map, orientation) {
  const g = LAYOUT[orientation];
  const lanes = lanesOf(map);
  const depth = (lanes.count - 1) * g.lane;
  const longFor = (rows, gap) => g.start + (rows - 1) * g.room + rows * gap + g.boss;
  const rows = Math.max(1, map.height);
  const full = longFor(Math.max(FULL_ACT, rows), g.gap);
  const gap = orientation === "across" ? (full - longFor(rows, 0)) / rows : g.gap;
  const long = g.edge * 2 + longFor(rows, gap);
  const along = (n) => {
    if (n.kind === "start") return g.edge + g.start / 2;
    if (n.kind === "boss") return long - g.edge - g.boss / 2;
    return g.edge + g.start + gap + g.room / 2 + (n.row - 1) * (g.room + gap);
  };
  const here = map.nodes.find((n) => n.current);
  const pinRoom = pinOffset(here?.kind ?? "", g) + PIN.height + PIN.lift + 1;
  if (orientation === "up") {
    // As wide as a full map, its roads in the middle. A pin on the boss needs room over it.
    const width = (g.edge + g.icon / 2) * 2 + (map.width - 1) * g.lane;
    const top = here?.kind === "boss" ? Math.max(0, pinRoom - g.edge - g.boss / 2) : 0;
    return { width, height: long + top, at: (n) => ({ x: (width - depth) / 2 + (n.col - lanes.first) * g.lane, y: top + long - along(n) }) };
  }
  const side = Math.max(g.edge + g.boss / 2, pinRoom);
  return { width: long, height: side * 2 + depth, at: (n) => ({ x: along(n), y: side + (n.col - lanes.first) * g.lane }) };
}

/**
 * The dotted path between two rooms. It stops short of both pictures, as far
 * from one as from the other, so no dots run through a drawing.
 * @param {{ x: number, y: number, node: any }} a @param {{ x: number, y: number, node: any }} b @param {any} g @param {boolean} isWalked
 */
function pathLine(a, b, g, isWalked) {
  const size = ({ kind, visited }) => (kind === "start" || kind === "boss" ? g[kind] : visited ? g.icon * RING.scale * RING.ink : g.room);
  const reach = ({ node }) => size(node) / 2 + DOT_ROOM;
  const length = Math.hypot(b.x - a.x, b.y - a.y);
  const bare = length - reach(a) - reach(b);
  const dots = isWalked ? DOTS.walked : DOTS.ahead;
  const drawn = Math.max(0, Math.floor(bare / dots)) * dots + 0.1;
  const from = (reach(a) + (bare - drawn) / 2) / length;
  const to = from + drawn / length;
  const point = (share) => [a.x + (b.x - a.x) * share, a.y + (b.y - a.y) * share].map((value) => Number(value.toFixed(2)));
  const [[x1, y1], [x2, y2]] = [point(from), point(to)];
  return `<line class="lr-edge${isWalked ? " is-walked" : ""}" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"/>`;
}

/** How a phone draws it: one road goes across, anything wider goes up. @param {any} map @returns {"up" | "line"} */
export const phoneOrientation = (map) => (lanesOf(map).count <= LINE.lanes && map.height <= LINE.rooms ? "line" : "up");

/**
 * The act map as an SVG, drawn with the game's own pictures on parchment:
 * every room, the dotted paths, the trail you walked, a hand-drawn circle
 * round each room you entered, your climber's pin where you are, and the
 * rooms you can go to next.
 * @param {any} map the act map from mapModel() in lib/live-run-model.js
 * @param {"across" | "up" | "line"} orientation
 * @param {{ climber: string, ancient: string, bossSrc: string | null }} extras
 */
export function mapSvg(map, orientation, extras = { climber: "", ancient: "", bossSrc: null }) {
  if (!map) return "";
  const g = LAYOUT[orientation];
  const { width, height, at: place } = boardOf(map, orientation);
  const at = new Map(map.nodes.map((n) => [n.id, { node: n, ...place(n) }]));
  const edges = map.edges.map((e) => {
    const a = at.get(e.from);
    const b = at.get(e.to);
    if (!a || !b) return "";
    return pathLine(a, b, g, e.walked);
  }).join("");
  // White game pictures (the visited circle, the ancient) are inked on the page, as the game tints them.
  const tint = `url(#lr-ink-${orientation})`;
  const img = (href, x, y, w, h, cls = "") => `<image${cls ? ` class="${cls}"` : ""}${cls.includes("lr-tint") ? ` filter="${tint}"` : ""} href="${href}" x="${x - w / 2}" y="${y - h / 2}" width="${w}" height="${h}"/>`;
  const nodes = map.nodes.map((n) => {
    const p = at.get(n.id);
    const state = n.current ? "is-current" : n.visited ? "is-visited" : n.next ? "is-next" : n.passed ? "is-passed" : "is-ahead";
    const label = `${NODE_NAMES[n.kind] || "Room"}${n.current ? ", you are here" : n.next ? ", you can go here next" : n.visited ? ", visited" : ""}`;
    let mark;
    if (n.kind === "boss") {
      mark = extras.bossSrc ? img(extras.bossSrc, p.x, p.y, g.boss, g.boss, "lr-tint") : img(art("elite"), p.x, p.y, g.icon * 1.4, g.icon * 1.4);
    } else if (n.kind === "start") {
      mark = ANCIENTS.has(extras.ancient)
        ? img(art(`ancient-${extras.ancient}`), p.x, p.y, g.start, g.start, "lr-tint")
        : `<rect class="lr-start" x="${p.x - 8}" y="${p.y - 8}" width="16" height="16" transform="rotate(45 ${p.x} ${p.y})"/>`;
    } else {
      mark = img(art(ROOM_ART.has(n.kind) ? n.kind : "unknown"), p.x, p.y, g.icon, g.icon, "lr-room");
    }
    const ring = n.visited && n.kind !== "start" && n.kind !== "boss" ? img(art("circle"), p.x, p.y, g.icon * RING.scale, g.icon * RING.scale, "lr-tint lr-circle") : "";
    return `<g class="lr-node ${state}" data-kind="${n.kind}"><title>${esc(label)}</title><g class="lr-mark">${mark}</g>${ring}</g>`;
  }).join("");
  const here = map.nodes.find((n) => n.current);
  let pin = "";
  if (here) {
    const p = at.get(here.id);
    const pinArt = CLIMBERS.has(extras.climber) ? art(`marker-${extras.climber}`) : null;
    pin = pinArt
      ? `<g class="lr-pin" aria-hidden="true">${img(pinArt, p.x, p.y - pinOffset(here.kind, g) - PIN.height / 2, PIN.width, PIN.height)}</g>`
      : "";
  }
  return `
    <svg class="lr-map-svg lr-map-${orientation}" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" role="img" aria-label="Act map: the road you took and where you are">
      <defs>
        <filter id="lr-ink-${orientation}" color-interpolation-filters="sRGB"><feColorMatrix type="matrix" values="0 0 0 0 0.24  0 0 0 0 0.16  0 0 0 0 0.11  0 0 0 0.9 0"/></filter>
      </defs>
      <g class="lr-edges">${edges}</g>
      <g class="lr-nodes">${nodes}</g>
      ${pin}
    </svg>`;
}

function hpTone(hp, maxHp) {
  const share = maxHp > 0 ? hp / maxHp : 0;
  return share >= 0.6 ? "good" : share >= 0.3 ? "warn" : "low";
}

function potionsHtml(model) {
  const filled = model.potions.map((p) => `
    <li class="lr-potion" title="${esc(p.label)}">${p.src ? `<img src="${esc(p.src)}" alt="${esc(p.label)}" width="28" height="28" loading="lazy" decoding="async">` : `<span class="lr-potion-glyph">${esc(p.label.slice(0, 1))}</span>`}</li>`).join("");
  const empty = Math.max(0, model.potionSlots - model.potions.length);
  const slots = Array.from({ length: empty }, () => '<li class="lr-potion is-empty" aria-hidden="true"></li>').join("");
  return `<ul class="lr-potions" aria-label="${model.potions.length} of ${model.potionSlots} potion slots filled">${filled}${slots}</ul>`;
}

function partyHtml(model) {
  if (!model.party || model.party.length < 2) return "";
  const rows = model.party.map((p) => `
    <li class="lr-mate${p.isYou ? " is-you" : ""}" title="${esc(p.charName)}${p.isYou ? " (you)" : ""}: ${p.hp}/${p.maxHp} HP">
      <span class="lr-mate-face">${p.portraitHtml}</span>
      <span class="lr-mate-hp" data-tone="${hpTone(p.hp, p.maxHp)}" style="--lr-fill:${Math.round((p.maxHp > 0 ? p.hp / p.maxHp : 0) * 100)}%"><i></i></span>
      <span class="lr-mate-name">${p.isYou ? "You" : esc(p.charName)}</span>
    </li>`).join("");
  return `<ul class="lr-party" aria-label="Your party">${rows}</ul>`;
}

/** The one-line strip: live (or paused) run at a glance, with the Show run toggle. */
function barHtml(model, { expanded, now }) {
  const paused = model.state === "paused";
  const saved = paused ? `last played ${model.agoText}` : `saved ${model.agoText}`;
  const hpPct = model.maxHp > 0 ? Math.round((model.hp / model.maxHp) * 100) : 0;
  const mode = model.modeLabel ? `<span class="lr-mode">${esc(model.modeLabel)}</span>` : "";
  return `
    <div class="lr-bar">
      <div class="lr-who">
        <span class="lr-portrait" aria-hidden="true">${model.portraitHtml}</span>
        <div class="lr-id">
          <p class="lr-eyebrow"><span class="lr-dot" aria-hidden="true"></span>${paused ? "Paused run" : "Climbing now"}<span class="lr-saved"> · ${esc(saved)}</span></p>
          <h3 class="lr-title">${esc(model.charName)}${model.ascLabel ? ` <span class="lr-asc">${esc(model.ascLabel)}</span>` : ""}${mode}</h3>
          <p class="lr-where">Act ${model.actNumber}${model.actName ? ` · ${esc(model.actName)}` : ""} · Floor ${model.floor}</p>
          ${partyHtml(model)}
        </div>
      </div>
      <dl class="lr-stats">
        <div class="lr-stat lr-stat-hp">
          <dt>HP</dt>
          <dd><span class="lr-hpbar" data-tone="${hpTone(model.hp, model.maxHp)}" style="--lr-fill:${hpPct}%"><i></i></span><span class="lr-num"><b>${model.hp}</b>/${model.maxHp}</span></dd>
        </div>
        <div class="lr-stat lr-stat-gold"><dt>Gold</dt><dd><span class="lr-coin" aria-hidden="true"></span><b>${model.gold}</b></dd></div>
        <div class="lr-stat lr-stat-potions"><dt>Potions</dt><dd>${potionsHtml(model)}</dd></div>
        <div class="lr-stat lr-stat-time"><dt>Time</dt><dd><b>${esc(model.clock)}</b></dd></div>
      </dl>
      <button class="lr-toggle" type="button" data-lr-toggle aria-expanded="${expanded ? "true" : "false"}" aria-controls="lr-body">
        <span>${expanded ? "Hide run" : "Show run"}</span>
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="6 9 12 15 18 9"/></svg>
      </button>
    </div>`;
}

function deckHtml(model) {
  const tiles = model.deck.map((card) => {
    const name = `${card.label}${card.upgraded ? "+" : ""}`;
    return `
      <li class="lr-card${card.count > 1 ? " is-stack" : ""}${card.upgraded ? " is-upgraded" : ""}" title="${esc(name)}${card.count > 1 ? ` ×${card.count}` : ""}">
        ${card.src ? `<img src="${esc(card.src)}" alt="${esc(name)}" width="205" height="256" loading="lazy" decoding="async">` : `<span class="lr-card-glyph">${esc(name)}</span>`}
        ${card.count > 1 ? `<span class="lr-card-count" aria-hidden="true">×${card.count}</span>` : ""}
      </li>`;
  }).join("");
  return `
    <section class="lr-sec lr-sec-deck" aria-labelledby="lr-deck-h">
      <header class="lr-sec-head"><h4 id="lr-deck-h">Deck</h4><span class="lr-count">${model.deckCount} cards</span></header>
      <ul class="lr-deck">${tiles}</ul>
    </section>`;
}

function relicsHtml(model) {
  const relics = model.relics.map((r) => `
    <li class="lr-relic" title="${esc(r.label)}">
      <span class="lr-relic-orb">${r.src ? `<img src="${esc(r.src)}" alt="" width="40" height="40" loading="lazy" decoding="async">` : `<span class="lr-relic-glyph">${esc(r.label.slice(0, 2))}</span>`}</span>
      <span class="lr-relic-name">${esc(r.label)}</span>
    </li>`).join("");
  const potions = model.potions.map((p) => `
    <li class="lr-relic" title="${esc(p.label)}">
      <span class="lr-relic-orb is-potion">${p.src ? `<img src="${esc(p.src)}" alt="" width="40" height="40" loading="lazy" decoding="async">` : ""}</span>
      <span class="lr-relic-name">${esc(p.label)}</span>
    </li>`).join("");
  return `
    <section class="lr-sec lr-sec-relics" aria-labelledby="lr-relics-h">
      <header class="lr-sec-head"><h4 id="lr-relics-h">Relics</h4><span class="lr-count">${model.relics.length}</span></header>
      <ul class="lr-relics">${relics}</ul>
      ${potions ? `<header class="lr-sec-head lr-sec-head-sub"><h4>Potions</h4><span class="lr-count">${model.potions.length} of ${model.potionSlots}</span></header><ul class="lr-relics">${potions}</ul>` : ""}
    </section>`;
}

function linesHtml(model) {
  if (!model.lines.length) return "";
  return `
    <section class="lr-sec lr-sec-lines" aria-labelledby="lr-lines-h">
      <header class="lr-sec-head"><h4 id="lr-lines-h">From your runs</h4></header>
      <ul class="lr-lines">${model.lines.map((line) => `<li>${esc(line)}</li>`).join("")}</ul>
    </section>`;
}

function mapHtml(model) {
  if (!model.map) return "";
  const boss = model.boss
    ? `<span class="lr-boss">${model.boss.src ? `<img src="${esc(model.boss.src)}" alt="" width="44" height="44" loading="lazy" decoding="async">` : ""}<span><small>Boss</small>${esc(model.boss.label)}</span></span>`
    : "";
  return `
    <section class="lr-sec lr-sec-map" aria-labelledby="lr-map-h">
      <header class="lr-sec-head"><h4 id="lr-map-h">Act ${model.actNumber}${model.actName ? ` · ${esc(model.actName)}` : ""}</h4>${boss}</header>
      <div class="lr-map" data-lr-map>
        ${mapSvg(model.map, "across", model.mapExtras)}
        ${mapSvg(model.map, phoneOrientation(model.map), model.mapExtras)}
      </div>
    </section>`;
}

/**
 * The strip for a live or paused run. The run view below it is in the page
 * either way, hidden until the player opens it.
 * @param {any} model
 * @param {{ expanded: boolean, now: number }} options
 */
export function stripHtml(model, options) {
  return `
    <section class="lr" data-state="${model.state}" data-char="${esc(model.charKey)}" aria-label="${model.state === "paused" ? "Paused run" : "Run in progress"}">
      ${barHtml(model, options)}
      <div class="lr-body" id="lr-body"${options.expanded ? "" : " hidden"}>
        ${mapHtml(model)}
        <div class="lr-cols">
          ${linesHtml(model)}
          ${deckHtml(model)}
          ${relicsHtml(model)}
        </div>
      </div>
    </section>`;
}

/**
 * The run that just ended, in the strip's place until dismissed.
 * @param {{ tone: "win" | "loss" | "abandoned", charKey: string, charName: string, portraitHtml: string, headline: string, sub: string, facts: string[], agoText: string, runId: string }} recap
 */
export function recapHtml(recap) {
  const facts = recap.facts.filter(Boolean).map((f) => `<li>${esc(f)}</li>`).join("");
  return `
    <section class="lr lr-recap" data-state="ended" data-tone="${recap.tone}" data-char="${esc(recap.charKey)}" aria-label="Run over">
      <div class="lr-bar">
        <div class="lr-who">
          <span class="lr-portrait" aria-hidden="true">${recap.portraitHtml}</span>
          <div class="lr-id">
            <p class="lr-eyebrow"><span class="lr-dot" aria-hidden="true"></span>${recap.tone === "win" ? "Victory" : "Run over"}<span class="lr-saved"> · ${esc(recap.agoText)}</span></p>
            <h3 class="lr-title lr-headline">${esc(recap.headline)}</h3>
            <p class="lr-where">${esc(recap.sub)}</p>
          </div>
        </div>
        ${facts ? `<ul class="lr-facts">${facts}</ul>` : ""}
        <div class="lr-actions">
          <button class="lr-btn lr-btn-primary" type="button" data-lr-open="${esc(recap.runId)}">Open run</button>
          <button class="lr-btn" type="button" data-lr-share="${esc(recap.runId)}">Share</button>
          <button class="lr-close" type="button" data-lr-dismiss aria-label="Dismiss">×</button>
        </div>
      </div>
    </section>`;
}
