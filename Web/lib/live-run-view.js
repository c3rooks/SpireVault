// The "Climbing now" strip on Overview, its expanded run view, the act map
// and the run-over recap. HTML strings only; every name and number from the
// save passes through esc(). Styles: lib/live-run.css (both looks).

const ICON_BASE = "/assets/sts2/map-icons";

export function esc(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

const NODE_NAMES = Object.freeze({
  combat: "Enemy", elite: "Elite", rest: "Rest site", shop: "Merchant", chest: "Treasure", event: "Unknown", boss: "Boss", start: "Ancient",
});

/** Map geometry per orientation: across (desktop, start on the left) or up (phone, start at the bottom, like the game). */
const LAYOUT = Object.freeze({
  across: { step: 56, lane: 46, pad: 40, icon: 30, boss: 46 },
  up: { step: 50, lane: 46, pad: 40, icon: 30, boss: 46 },
});

function point(node, map, orientation) {
  const g = LAYOUT[orientation];
  if (orientation === "across") return { x: g.pad + node.row * g.step, y: g.pad + node.col * g.lane };
  return { x: g.pad + node.col * g.lane, y: g.pad + (map.height - node.row) * g.step };
}

/**
 * The act map as an SVG: the game's rooms and paths, the road walked so far,
 * where you are, and the rooms you can go to next.
 * @param {any} map the act map from mapModel() in lib/live-run-model.js
 * @param {"across" | "up"} orientation
 */
export function mapSvg(map, orientation) {
  if (!map) return "";
  const g = LAYOUT[orientation];
  const across = orientation === "across";
  const width = across ? g.pad * 2 + map.height * g.step : g.pad * 2 + (map.width - 1) * g.lane;
  const height = across ? g.pad * 2 + (map.width - 1) * g.lane : g.pad * 2 + map.height * g.step;
  const at = new Map(map.nodes.map((n) => [n.id, { node: n, ...point(n, map, orientation) }]));
  const edges = map.edges.map((e) => {
    const a = at.get(e.from);
    const b = at.get(e.to);
    if (!a || !b) return "";
    return `<line class="lr-edge${e.walked ? " is-walked" : ""}" x1="${a.x}" y1="${a.y}" x2="${b.x}" y2="${b.y}"/>`;
  }).join("");
  const nodes = map.nodes.map((n) => {
    const p = at.get(n.id);
    const size = n.kind === "boss" ? g.boss : g.icon;
    const state = n.current ? "is-current" : n.visited ? "is-visited" : n.next ? "is-next" : n.passed ? "is-passed" : "is-ahead";
    const label = `${NODE_NAMES[n.kind] || "Room"}${n.current ? ", you are here" : n.next ? ", you can go here next" : n.visited ? ", visited" : ""}`;
    const mark = n.kind === "start"
      ? `<rect class="lr-start" x="${p.x - 7}" y="${p.y - 7}" width="14" height="14" transform="rotate(45 ${p.x} ${p.y})"/>`
      : `<image href="${ICON_BASE}/${n.kind}.webp" x="${p.x - size / 2}" y="${p.y - size / 2}" width="${size}" height="${size}"/>`;
    const ring = n.current || n.next ? `<circle class="lr-ring" cx="${p.x}" cy="${p.y}" r="${size / 2 + 6}"/>` : "";
    return `<g class="lr-node ${state}" data-kind="${n.kind}"><title>${esc(label)}</title>${ring}${mark}</g>`;
  }).join("");
  const here = map.nodes.find((n) => n.current);
  let you = "";
  if (here) {
    const p = at.get(here.id);
    const tagY = across ? p.y - g.icon / 2 - 14 : p.y - g.icon / 2 - 14;
    you = `<g class="lr-you" aria-hidden="true"><rect x="${p.x - 19}" y="${tagY - 11}" width="38" height="18" rx="9"/><text x="${p.x}" y="${tagY + 2}">You</text></g>`;
  }
  return `
    <svg class="lr-map-svg lr-map-${orientation}" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" role="img" aria-label="Act map: the road you took and where you are">
      <g class="lr-edges">${edges}</g>
      <g class="lr-nodes">${nodes}</g>
      ${you}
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
        ${mapSvg(model.map, "across")}
        ${mapSvg(model.map, "up")}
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
