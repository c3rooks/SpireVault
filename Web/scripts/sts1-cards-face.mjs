/* eslint-env browser */
/**
 * Page-side half of build-sts1-cards.mjs: loaded into a blank Chromium page as
 * `globalThis.Sts1CardFace`, it draws one Slay the Spire 1 card from the
 * game's own art and fonts.
 *
 * Positions come from the game's code. SingleCardViewPopup (the large card
 * view) places the 1024-size art, where a card is about 600x840; that is the
 * unit used below, measured from the card's centre with y pointing up, as in
 * the game. Text sizes are AbstractCard's (cards in hand, rewards and the
 * library), doubled into the same unit. The view is framed like the second
 * game's faces, so both sets line up in one grid.
 */

const VIEW = Object.freeze({ width: 740, height: 924 });
const OUT = Object.freeze({ width: 410, height: 512 });
const SCALE = OUT.width / VIEW.width;
const CENTER = Object.freeze({ x: VIEW.width / 2, y: VIEW.height / 2 });
const REGION_CENTER = 512;

const COLOR = Object.freeze({ cream: [255, 246, 226], green: [127, 255, 0], gold: [239, 200, 81] });
const rgb = ([r, g, b], shade = 1) => `rgb(${Math.round(r * shade)},${Math.round(g * shade)},${Math.round(b * shade)})`;

/** Kreon's capital height as a share of the font size; the game centres and spaces lines by it. */
const CAP = 0.691;

// The game lets a title without a cost above 0 grow to 420; the two between 413 and 420 would touch the energy orb.
const TITLE = Object.freeze({ size: 54, smallScale: 0.85, maxWidth: 360, maxWidthNoCost: 413, y: 338, border: 4, borderShade: 0.35, shadow: 6 });
const TYPE = Object.freeze({ size: 34, spacing: -2, x: 3, y: -41, color: "rgb(89,89,89)", plateWidth: 96, minStretch: 1.1 });
const COST = Object.freeze({ size: 76, x: -292, oneX: -284, y: 404, border: 8, borderShade: 0.3, shadow: 6 });
const ORB = Object.freeze({ x: -270, y: 380, size: 164 });
const PORTRAIT = Object.freeze({ width: 500, height: 380, y: 136 });
const CARD_SHADOW = Object.freeze({ x: 36, y: 28, alpha: 0.25 });
const DESCRIPTION = Object.freeze({
  size: 48, cap: 34, y: -212, lineHeight: 1.53, shadowX: 4, shadowY: 3,
  // AbstractCard.initializeDescription wraps at the 1080p size: whole-pixel letter widths, 24 pixels tall.
  wrapSize: 24, wrapWidth: 237, orbWidth: 24,
  // The lowest the type plate reaches: a tall text block starts under it.
  top: -66,
});
const SHADOW_COLOR = "rgba(0,0,0,0.25)";
const LANCZOS_LOBES = 3;

const state = { atlas: null, orbs: null, keywords: new Set() };

function canvasOf(width, height) {
  const canvas = new OffscreenCanvas(width, height);
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  return { canvas, ctx };
}

async function decode(base64) {
  const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
  return createImageBitmap(new Blob([bytes], { type: "image/png" }));
}

/** @param {{ pages: Record<string,string>, regions: object, orbPage: string, orbRegions: object, regular: string, bold: string, keywords: string[] }} setup */
async function init(setup) {
  const pages = Object.fromEntries(await Promise.all(
    Object.entries(setup.pages).map(async ([name, data]) => [name, await decode(data)]),
  ));
  state.atlas = { pages, regions: setup.regions };
  state.orbs = { page: await decode(setup.orbPage), regions: setup.orbRegions };
  state.keywords = new Set(setup.keywords);
  for (const [family, data] of [["Kreon1", setup.regular], ["Kreon1Bold", setup.bold]]) {
    const face = new FontFace(family, `url(data:font/ttf;base64,${data})`);
    document.fonts.add(await face.load());
  }
}

/** Draws an atlas region where the game puts it: its untrimmed square centred on (x, y). */
function drawRegion(ctx, name, { x = 0, y = 0, center = REGION_CENTER, stretchX = 1 } = {}) {
  const region = state.atlas.regions[name];
  if (!region) throw new Error(`no atlas region ${name}`);
  const left = (region.offsetX - center) * stretchX;
  const top = region.height + region.offsetY - center;
  ctx.drawImage(
    state.atlas.pages[region.page], region.x, region.y, region.width, region.height,
    CENTER.x + x + left, CENTER.y - y - top, region.width * stretchX, region.height,
  );
}

/** Kernels for shrinking `from` samples to `to`: for every output sample, the first input index and its weights. */
function lanczosKernels(from, to) {
  const ratio = from / to;
  const support = LANCZOS_LOBES * ratio;
  const sinc = (v) => (v === 0 ? 1 : Math.sin(Math.PI * v) / (Math.PI * v));
  return Array.from({ length: to }, (_, i) => {
    const center = (i + 0.5) * ratio;
    const first = Math.max(0, Math.ceil(center - support - 0.5));
    const last = Math.min(from - 1, Math.floor(center + support - 0.5));
    const weights = [];
    for (let j = first; j <= last; j += 1) {
      const v = (j + 0.5 - center) / ratio;
      weights.push(sinc(v) * sinc(v / LANCZOS_LOBES));
    }
    const total = weights.reduce((sum, w) => sum + w, 0);
    return { first, weights: Float32Array.from(weights, (w) => w / total) };
  });
}

/** Shrinks the art once, straight to its final size; sharper than the browser's own scaling. */
function shrink(source, width, height) {
  const input = source.ctx.getImageData(0, 0, source.canvas.width, source.canvas.height);
  const { width: w, height: h, data } = input;
  const wide = new Float32Array(width * h * 4);
  const columns = lanczosKernels(w, width);
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const { first, weights } = columns[x];
      let r = 0; let g = 0; let b = 0; let a = 0;
      for (let k = 0; k < weights.length; k += 1) {
        const at = (y * w + first + k) * 4;
        const alpha = data[at + 3] * weights[k];
        r += data[at] * alpha; g += data[at + 1] * alpha; b += data[at + 2] * alpha; a += alpha;
      }
      wide.set([r, g, b, a], (y * width + x) * 4);
    }
  }
  const output = new ImageData(width, height);
  const rows = lanczosKernels(h, height);
  for (let y = 0; y < height; y += 1) {
    const { first, weights } = rows[y];
    for (let x = 0; x < width; x += 1) {
      let r = 0; let g = 0; let b = 0; let a = 0;
      for (let k = 0; k < weights.length; k += 1) {
        const at = ((first + k) * width + x) * 4;
        r += wide[at] * weights[k]; g += wide[at + 1] * weights[k]; b += wide[at + 2] * weights[k]; a += wide[at + 3] * weights[k];
      }
      const at = (y * width + x) * 4;
      if (a <= 0) continue;
      output.data[at] = r / a; output.data[at + 1] = g / a; output.data[at + 2] = b / a; output.data[at + 3] = a;
    }
  }
  const result = canvasOf(width, height);
  result.ctx.putImageData(output, 0, 0);
  return result.canvas;
}

function setFont(ctx, family, size, spacing = 0) {
  ctx.font = `${size}px ${family}`;
  // The game's font loader reads neither kerning nor ligatures out of Kreon.
  ctx.fontKerning = "none";
  ctx.textRendering = "optimizeSpeed";
  ctx.letterSpacing = `${spacing}px`;
}

/** How far the type plate's middle is stretched for a label, and how far its ends move out. */
function plateStretch(ctx, label) {
  setFont(ctx, "Kreon1Bold", TYPE.size, TYPE.spacing);
  const width = ctx.measureText(label).width;
  return { scale: (width / TYPE.plateWidth - 1) * 2 + 1, offset: (width - TYPE.plateWidth) / 2 };
}

/** Everything but the words: the card's art at final size. */
async function drawArt(card) {
  const { canvas, ctx } = canvasOf(VIEW.width, VIEW.height);
  const silhouette = canvasOf(VIEW.width, VIEW.height);
  drawRegion(silhouette.ctx, card.art.background);
  silhouette.ctx.globalCompositeOperation = "source-in";
  silhouette.ctx.fillStyle = "#000";
  silhouette.ctx.fillRect(0, 0, VIEW.width, VIEW.height);
  ctx.globalAlpha = CARD_SHADOW.alpha;
  ctx.drawImage(silhouette.canvas, CARD_SHADOW.x, CARD_SHADOW.y);
  ctx.globalAlpha = 1;

  drawRegion(ctx, card.art.background);
  const portrait = await decode(card.portrait);
  if (portrait.width !== PORTRAIT.width || portrait.height !== PORTRAIT.height) {
    throw new Error(`portrait is ${portrait.width}x${portrait.height}`);
  }
  ctx.drawImage(portrait, CENTER.x - PORTRAIT.width / 2, CENTER.y - PORTRAIT.y - PORTRAIT.height / 2);
  drawRegion(ctx, card.art.frame);
  const plate = plateStretch(ctx, card.typeLabel);
  if (plate.scale > TYPE.minStretch) {
    drawRegion(ctx, card.art.plate.center, { stretchX: plate.scale });
    drawRegion(ctx, card.art.plate.left, { x: -plate.offset });
    drawRegion(ctx, card.art.plate.right, { x: plate.offset });
  }
  drawRegion(ctx, card.art.banner);
  if (card.art.orb) drawRegion(ctx, card.art.orb, { x: ORB.x, y: ORB.y, center: ORB.size / 2 });
  return shrink({ canvas, ctx }, OUT.width, OUT.height);
}

/** Text with the game's border and drop shadow. (x, y) is the left end of the baseline, in card units. */
function drawText(ctx, text, x, y, { family, size, spacing = 0, color, border = 0, borderColor, shadowX = 0, shadowY = shadowX, miter = false }) {
  const layer = canvasOf(OUT.width, OUT.height);
  setFont(layer.ctx, family, size * SCALE, spacing * SCALE);
  const [left, baseline] = [(CENTER.x + x) * SCALE, (CENTER.y - y) * SCALE];
  if (border) {
    layer.ctx.lineWidth = border * 2 * SCALE;
    layer.ctx.lineJoin = miter ? "miter" : "round";
    layer.ctx.miterLimit = 3;
    layer.ctx.strokeStyle = borderColor;
    layer.ctx.strokeText(text, left, baseline);
  }
  layer.ctx.fillStyle = color;
  layer.ctx.fillText(text, left, baseline);
  ctx.save();
  if (shadowX || shadowY) {
    ctx.shadowColor = SHADOW_COLOR;
    ctx.shadowOffsetX = shadowX * SCALE;
    ctx.shadowOffsetY = shadowY * SCALE;
  }
  ctx.drawImage(layer.canvas, 0, 0);
  ctx.restore();
}

function widthOf(ctx, text, family, size, spacing = 0) {
  setFont(ctx, family, size, spacing);
  return ctx.measureText(text).width;
}

function drawTitle(ctx, face) {
  const limit = face.cost > 0 || face.cost === -1 ? TITLE.maxWidth : TITLE.maxWidthNoCost;
  const fits = widthOf(ctx, face.name, "Kreon1", TITLE.size) <= limit;
  const size = fits ? TITLE.size : TITLE.size * TITLE.smallScale;
  const tint = face.changed.name ? COLOR.green : COLOR.cream;
  const width = widthOf(ctx, face.name, "Kreon1", size);
  drawText(ctx, face.name, -width / 2, TITLE.y - (size * CAP) / 2, {
    family: "Kreon1", size, color: rgb(tint), border: TITLE.border, borderColor: rgb(tint, TITLE.borderShade), shadowX: TITLE.shadow,
  });
  return width;
}

function drawCost(ctx, face) {
  if (face.cost < -1) return;
  const text = face.cost === -1 ? "X" : String(face.cost);
  const tint = face.changed.cost ? COLOR.green : COLOR.cream;
  drawText(ctx, text, face.cost === 1 ? COST.oneX : COST.x, COST.y - COST.size * CAP, {
    family: "Kreon1Bold", size: COST.size, color: rgb(tint), border: COST.border, borderColor: rgb(tint, COST.borderShade), shadowX: COST.shadow, miter: true,
  });
}

function drawType(ctx, label) {
  const width = widthOf(ctx, label, "Kreon1Bold", TYPE.size, TYPE.spacing) - TYPE.spacing;
  drawText(ctx, label, TYPE.x - width / 2, TYPE.y - (TYPE.size * CAP) / 2, { family: "Kreon1Bold", size: TYPE.size, spacing: TYPE.spacing, color: TYPE.color });
}

/** Splits rules text into lines the way AbstractCard.initializeDescription does. */
function wrapDescription(ctx, text) {
  setFont(ctx, "Kreon1", 1000);
  const advances = new Map();
  const advance = (char) => {
    if (!advances.has(char)) advances.set(char, Math.round((ctx.measureText(char).width * DESCRIPTION.wrapSize) / 1000));
    return advances.get(char);
  };
  const measure = (string) => [...string].reduce((sum, char) => sum + advance(char), 0);
  const lines = [];
  let line = [];
  let width = 0;
  const endLine = () => { if (line.length) lines.push(line); line = []; width = 0; };
  for (const raw of text.split(" ").filter(Boolean)) {
    if (raw === "NL") { endLine(); continue; }
    const punctuated = !raw.endsWith("]") && !/[\p{L}\p{N}]$/u.test(raw);
    const word = punctuated ? raw.slice(0, -1) : raw;
    const tail = `${punctuated ? raw.at(-1) : ""} `;
    const isKeyword = state.keywords.has(word.toLowerCase());
    let wordWidth = measure(word + tail);
    if (/^\[[RGBW]\]$/.test(word)) wordWidth = measure(tail) + DESCRIPTION.orbWidth;
    else if (/^![DBM]$/.test(word)) wordWidth = measure(word);
    if (width + wordWidth > DESCRIPTION.wrapWidth) endLine();
    line.push(isKeyword ? `*${raw}` : raw);
    width += wordWidth;
  }
  endLine();
  return lines;
}

/** One word of a line as the runs AbstractCard.renderDescription draws: text in a color, or an energy orb. */
function runsOf(token, face) {
  if (token.startsWith("*")) {
    const word = token.slice(1);
    const cut = /[\p{L}+]$/u.test(word) ? word.length : word.length - 1;
    return [{ text: word.slice(0, cut), tint: "gold" }, { text: word.slice(cut), tint: "cream" }].filter((run) => run.text);
  }
  const value = /^!([DBM])!(.?)$/.exec(token);
  if (value) {
    const [, letter, after] = value;
    const runs = [{ text: String(face.values[letter]), tint: face.changed[letter] ? "green" : "cream" }];
    return after ? [...runs, { text: after, tint: "cream" }] : runs;
  }
  const orb = /^\[([RGBW])\](.?)$/.exec(token);
  if (orb) return [{ orb: { R: "red", G: "green", B: "blue", W: "purple" }[orb[1]] }, { text: orb[2], tint: "cream" }].filter((run) => run.orb || run.text);
  return [{ text: token, tint: "cream" }];
}

/** Neighbouring words of one color become one run, so spaces fall where the font puts them. */
function lineRuns(tokens, face) {
  const runs = [];
  tokens.forEach((token, index) => {
    const words = runsOf(token, face);
    if (index > 0) words.unshift({ text: " ", tint: runs.at(-1).tint ?? "cream" });
    for (const run of words) {
      const last = runs.at(-1);
      if (run.text && last?.text && last.tint === run.tint) runs[runs.length - 1] = { text: last.text + run.text, tint: run.tint };
      else runs.push(run);
    }
  });
  return runs;
}

function drawOrb(ctx, name, x, y) {
  const region = state.orbs.regions[name];
  // Drawn pixel for pixel: the art is only 24 pixels wide, and enlarging it would blur it.
  const left = Math.round((CENTER.x + x + DESCRIPTION.orbWidth) * SCALE - region.width / 2);
  const top = Math.round((CENTER.y - y) * SCALE - region.height / 2);
  ctx.drawImage(state.orbs.page, region.x, region.y, region.width, region.height, left, top, region.width, region.height);
}

function drawDescription(ctx, face) {
  const lines = wrapDescription(ctx, face.text).map((tokens) => lineRuns(tokens, face));
  const { size, cap } = DESCRIPTION;
  const step = DESCRIPTION.lineHeight * cap;
  let first = DESCRIPTION.y + cap * (0.775 * lines.length - 0.375);
  first = Math.min(first, DESCRIPTION.top - cap / 2);
  const widthOfRun = (run) => (run.orb ? DESCRIPTION.orbWidth * 2 : widthOf(ctx, run.text, "Kreon1", size));
  const widths = lines.map((runs) => runs.reduce((sum, run) => sum + widthOfRun(run), 0));
  lines.forEach((runs, index) => {
    const y = first - index * step;
    let x = -widths[index] / 2;
    for (const run of runs) {
      if (run.orb) drawOrb(ctx, run.orb, x, y);
      else if (run.text.trim()) {
        drawText(ctx, run.text, x, y - (size * CAP) / 2, {
          family: "Kreon1", size, color: rgb(COLOR[run.tint]), shadowX: DESCRIPTION.shadowX, shadowY: DESCRIPTION.shadowY,
        });
      }
      x += widthOfRun(run);
    }
  });
  return {
    lines: lines.map((runs) => runs.map((run) => (run.orb ? `<${run.orb}>` : run.text)).join("")),
    widest: Math.max(...widths),
    bottom: first - (lines.length - 1) * step - cap / 2,
  };
}

async function toBase64(canvas, quality) {
  const blob = await canvas.convertToBlob({ type: "image/webp", quality });
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
}

/** Draws a card's faces (plain, then upgraded). Returns each image and what was measured while drawing it. */
async function render(card, quality) {
  const art = await drawArt(card);
  const faces = [];
  for (const face of card.faces) {
    const { canvas, ctx } = canvasOf(OUT.width, OUT.height);
    ctx.drawImage(art, 0, 0);
    const titleWidth = drawTitle(ctx, face);
    drawType(ctx, card.typeLabel);
    const description = drawDescription(ctx, face);
    drawCost(ctx, face);
    faces.push({ image: await toBase64(canvas, quality), titleWidth, ...description });
  }
  return faces;
}

globalThis.Sts1CardFace = Object.freeze({ init, render });
