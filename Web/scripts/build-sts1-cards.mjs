#!/usr/bin/env node
/**
 * Builds the Slay the Spire 1 card images and their data file from the
 * installed game: every card, plain and upgraded, drawn with the game's own
 * frames, portraits, fonts and words.
 *
 *   assets/sts1/cards/<slug>.webp        the card
 *   assets/sts1/cards/<slug>_plus.webp   the upgraded card, when it has one
 *   assets/sts1/cards-small-v1/          the same cards at half the size, for
 *                                        screens with one pixel per point:
 *                                        Safari shrinks the large ones there
 *                                        roughly, and their words break up
 *   assets/sts1/cards-data.json          name, color, type, rarity, cost
 *
 * <slug> is the card's ID as save files spell it, lowercased, with every run
 * of other characters turned into "_".
 *
 * Run by hand after a game patch; it needs the game installed and Playwright:
 *
 *   node scripts/build-sts1-cards.mjs [--only slug,slug]
 *   node scripts/build-sts1-cards.mjs --small   only the half-size set, from the large one
 *
 *   STS1_JAR=/path/to/desktop-1.0.jar   when the game is not where Steam puts it
 *
 * --only redraws those cards and leaves the data file alone. A card without a
 * portrait, cost, type or number, or with markup left in its text, stops the
 * build with its name.
 */

import { execFile } from "node:child_process";
import { mkdirSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { openJar } from "./sts1-cards-jar.mjs";
import { readCards } from "./sts1-cards-data.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const ASSET_ROOT = join(HERE, "..", "assets", "sts1");
const CARD_DIR = join(ASSET_ROOT, "cards");
/** Files under /assets are cached for a year: redrawn cards need a new folder name here and in lib/card-faces.js. */
const SMALL_DIR = join(ASSET_ROOT, "cards-small-v1");
const SMALL_ARGS = Object.freeze(["-quiet", "-m", "6", "-q", "88", "-alpha_q", "100", "-sharp_yuv", "-resize", "205", "256"]);
const SHRINK_AT_ONCE = 10;
const DATA_FILE = join(ASSET_ROOT, "cards-data.json");
const FACE_SCRIPT = join(HERE, "sts1-cards-face.mjs");

const run = promisify(execFile);
const DATA_VERSION = 1;
const QUALITY = 0.82;
const PAGES = 3;
const ATLAS = "cardui/cardui.atlas";
const ORB_ATLAS = "orbs/orb.atlas";
const UNPLAYABLE = -2;
const COST_X = -1;
/** Card units: the title must clear the energy orb, the text must stay in its box. */
const LIMIT = Object.freeze({ title: 470, text: 510, bottom: -386 });

/** Where the game's code looks for each type label in ui.json's SingleCardViewPopup text. */
const TYPE_LABEL_INDEX = Object.freeze({ attack: 0, skill: 1, power: 2, curse: 3, status: 7 });
/** ImageMaster's names for the art of each color. */
const ART_COLOR = Object.freeze({ RED: "red", GREEN: "green", BLUE: "blue", PURPLE: "purple", COLORLESS: "colorless", CURSE: "black" });

/** A libGDX texture atlas: region name -> page file, place on it, and the trim to undo. */
function parseAtlas(text) {
  const regions = {};
  let page = null;
  let region = null;
  let isPageStart = true;
  for (const line of text.split(/\r?\n/)) {
    if (!line.trim()) { isPageStart = true; continue; }
    if (isPageStart) { page = line.trim(); isPageStart = false; continue; }
    if (!/^\s/.test(line)) {
      if (!line.includes(":")) { region = { page }; regions[line.trim()] = region; }
      continue;
    }
    const [key, value] = line.trim().split(/:\s*/);
    const [a, b] = value.split(",").map((part) => Number(part));
    if (key === "xy") Object.assign(region, { x: a, y: b });
    if (key === "size") Object.assign(region, { width: a, height: b });
    if (key === "offset") Object.assign(region, { offsetX: a, offsetY: b });
  }
  return regions;
}

/** The atlas regions SingleCardViewPopup picks for a card. */
function artFor(card) {
  const color = ART_COLOR[card.frameColor];
  const shape = ["attack", "power"].includes(card.type) ? card.type : "skill";
  const tier = ["uncommon", "rare"].includes(card.rarity) ? card.rarity : "common";
  return {
    background: `1024/bg_${color === "black" ? "skill" : shape}_${color}`,
    frame: `1024/frame_${shape}_${tier}`,
    plate: { left: `1024/${tier}_left`, center: `1024/${tier}_center`, right: `1024/${tier}_right` },
    banner: `1024/banner_${tier}`,
    orb: card.plain.cost > UNPLAYABLE ? `1024/card_${color === "black" ? "colorless" : color}_orb` : null,
  };
}

function setupFor(jar) {
  const base64 = (name) => jar.read(name).toString("base64");
  const regions = parseAtlas(jar.read(ATLAS).toString("utf8"));
  const pages = Object.fromEntries([...new Set(Object.values(regions).map((r) => r.page))].map((page) => [page, base64(`cardui/${page}`)]));
  const words = jar.json("localization/eng/keywords.json")["Game Dictionary"];
  return {
    pages,
    regions,
    orbPage: base64("orbs/orb.png"),
    orbRegions: parseAtlas(jar.read(ORB_ATLAS).toString("utf8")),
    regular: base64("font/Kreon-Regular.ttf"),
    bold: base64("font/Kreon-Bold.ttf"),
    // TEXT is the energy tooltip and TODO a note to translators; neither is a keyword.
    keywords: Object.entries(words).filter(([key]) => key !== "TEXT" && key !== "TODO").flatMap(([, entry]) => entry.NAMES),
  };
}

function facesOf(card) {
  return [card.plain, card.plus].filter(Boolean);
}

/** What is wrong with a drawn face, if anything. */
function faceProblems(face, drawn) {
  const problems = [];
  const text = [face.name, ...drawn.lines].join(" / ");
  if (/[!*#\[\]{}]|\bNL\b|undefined|NaN/.test(text)) problems.push(`markup left in "${text}"`);
  if (drawn.titleWidth > LIMIT.title) problems.push(`title is ${Math.round(drawn.titleWidth)} wide`);
  if (drawn.widest > LIMIT.text) problems.push(`text is ${Math.round(drawn.widest)} wide`);
  if (drawn.bottom < LIMIT.bottom) problems.push(`text ends at ${Math.round(drawn.bottom)}`);
  return problems.map((problem) => `${face.name}: ${problem}`);
}

async function drawAll(jar, cards) {
  const require = createRequire(import.meta.url);
  const { chromium } = require("playwright");
  const browser = await chromium.launch();
  const typeLabels = jar.json("localization/eng/ui.json").SingleCardViewPopup.TEXT;
  const setup = setupFor(jar);
  const problems = [];
  const queue = [...cards];
  let files = 0;
  let bytes = 0;
  const work = async () => {
    const page = await browser.newPage();
    await page.addScriptTag({ path: FACE_SCRIPT, type: "module" });
    await page.waitForFunction(() => Boolean(globalThis.Sts1CardFace));
    await page.evaluate((s) => globalThis.Sts1CardFace.init(s), setup);
    for (let card = queue.shift(); card; card = queue.shift()) {
      const spec = {
        faces: facesOf(card),
        typeLabel: typeLabels[TYPE_LABEL_INDEX[card.type]],
        art: artFor(card),
        portrait: jar.read(portraitPath(card)).toString("base64"),
      };
      const drawn = await page.evaluate(([s, q]) => globalThis.Sts1CardFace.render(s, q), [spec, QUALITY]);
      drawn.forEach((face, index) => {
        problems.push(...faceProblems(spec.faces[index], face));
        const image = Buffer.from(face.image, "base64");
        writeFileSync(join(CARD_DIR, `${card.slug}${index ? "_plus" : ""}.webp`), image);
        files += 1;
        bytes += image.length;
      });
    }
  };
  try {
    await Promise.all(Array.from({ length: Math.min(PAGES, cards.length) }, work));
  } finally {
    await browser.close();
  }
  return { problems, files, bytes };
}

const portraitPath = (card) => `images/1024Portraits/${card.assetUrl}.png`;

function dataFor(cards) {
  const publicCost = (cost) => (cost === COST_X ? "X" : cost <= UNPLAYABLE ? null : cost);
  const entries = cards.map((card) => [card.slug, {
    name: card.plain.name,
    color: card.color,
    type: card.type,
    rarity: card.rarity,
    cost: publicCost(card.plain.cost),
    plus: Boolean(card.plus),
    ...(card.rarity === "basic" ? { basic: true } : {}),
  }]);
  return { version: DATA_VERSION, cards: Object.fromEntries(entries.sort(([a], [b]) => (a < b ? -1 : 1))) };
}

/** One card per line: small, and a patch shows up as a readable diff. */
function dataText({ version, cards }) {
  const rows = Object.entries(cards).map(([slug, card]) => `${JSON.stringify(slug)}:${JSON.stringify(card)}`);
  return `{"version":${version},"cards":{\n${rows.join(",\n")}\n}}\n`;
}

/** Every large card again at half the size. @returns {Promise<number>} how many */
async function writeSmall() {
  rmSync(SMALL_DIR, { recursive: true, force: true });
  mkdirSync(SMALL_DIR, { recursive: true });
  const files = readdirSync(CARD_DIR).filter((file) => file.endsWith(".webp"));
  await Promise.all(Array.from({ length: SHRINK_AT_ONCE }, async (_, lane) => {
    for (const file of files.filter((_file, i) => i % SHRINK_AT_ONCE === lane)) {
      await run("cwebp", [...SMALL_ARGS, join(CARD_DIR, file), "-o", join(SMALL_DIR, file)]);
    }
  }));
  return files.length;
}

/** Images of cards the game no longer has. */
function removeStale(cards) {
  const wanted = new Set(cards.flatMap((card) => [`${card.slug}.webp`, ...(card.plus ? [`${card.slug}_plus.webp`] : [])]));
  for (const file of readdirSync(CARD_DIR)) {
    if (file.endsWith(".webp") && !wanted.has(file)) rmSync(join(CARD_DIR, file));
  }
}

function fail(problems) {
  throw new Error(`${problems.length} problem(s):\n  ${problems.join("\n  ")}`);
}

async function main() {
  if (process.argv.includes("--small")) {
    console.log(`${await writeSmall()} half-size images`);
    return;
  }
  const onlyAt = process.argv.indexOf("--only");
  const only = onlyAt > 0 ? (process.argv[onlyAt + 1] ?? "").split(",").filter(Boolean) : null;
  const jar = openJar();
  const { cards, skipped, problems } = readCards(jar);
  problems.push(...cards.filter((card) => !jar.has(portraitPath(card))).map((card) => `${card.id}: no portrait at ${portraitPath(card)}`));
  const unknown = (only ?? []).filter((slug) => !cards.some((card) => card.slug === slug));
  problems.push(...unknown.map((slug) => `--only ${slug}: no such card`));
  if (problems.length) fail(problems);

  mkdirSync(CARD_DIR, { recursive: true });
  const wanted = only ? cards.filter((card) => only.includes(card.slug)) : cards;
  const drawn = await drawAll(jar, wanted);
  if (drawn.problems.length) fail(drawn.problems);
  if (!only) {
    removeStale(cards);
    writeFileSync(DATA_FILE, dataText(dataFor(cards)));
  }
  await writeSmall();
  jar.close();
  console.log(`${wanted.length} cards, ${drawn.files} images, ${(drawn.bytes / 1024 / 1024).toFixed(1)} MB (${skipped.length} unused classes skipped)`);
}

main().catch((error) => {
  console.error(`build-sts1-cards: ${error.message}`);
  process.exitCode = 1;
});
