#!/usr/bin/env node
/**
 * Writes the first game's pictures and names into Web/assets/sts1, straight
 * from the installed Slay the Spire: relics, Run History room icons, each
 * climber (character-select painting, stone button and the figure from the
 * fights), both games' logos for the switch, and the names of cards, relics,
 * potions and fights. Slay the Spire 2's logo is the one Steam keeps for its
 * library page (its own archive has it only as a compressed texture).
 *
 * Cards are drawn by scripts/build-sts1-cards.mjs; run that first.
 *
 *   node Web/scripts/build-sts1-art.mjs [--names | --logos]   (STS1_JAR=<path> for another copy of the game)
 *
 * Browsers keep these pictures for a year (/assets/* in _headers). Once they
 * are live, a changed picture needs a new name or folder.
 *
 * --names rewrites only the names and the list of pictures, not the pictures;
 * --logos rewrites only the two logos.
 */

import { execFile, execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { openJar } from "./sts1-cards-jar.mjs";
import { BOSS_FIGHTS, readFightNames, readPotionNames, readRelics } from "./sts1-relics.mjs";
import { drawInPage, posedTriangles, readAtlas } from "./sts1-spine.mjs";
import { slugId } from "../lib/sts1-run-parser.js?v=14";

const WEB = join(dirname(fileURLToPath(import.meta.url)), "..");
const OUT = join(WEB, "assets", "sts1");
const run = promisify(execFile);
/** Encoders running at once: quick, and leaves the computer usable. */
const AT_ONCE = 8;
const ICON_ARGS = Object.freeze(["-q", "92", "-m", "6", "-alpha_q", "100", "-sharp_yuv", "-quiet"]);
const PAINTING_ARGS = Object.freeze(["-q", "82", "-m", "6", "-sharp_yuv", "-quiet"]);
/** The Run History icons are pixel art: each pixel becomes a 3 x 3 square, so they stay crisp. */
const PIXEL_ZOOM = 3;
/** Figures are drawn at twice the game's size for clean edges. */
const FIGURE_ZOOM = 2;
const PAINTING_SIZE = Object.freeze([1600, 1000]);
const FACE_SIZE = 320;
/** What counts as part of a relic's picture, and the air left around it. */
const SEEN_ALPHA = 24;
const RELIC_AIR = 1.08;
/** How much larger relics are redrawn: from the game's 256 pixel files, and from its 128 pixel ones. */
const RELIC_ZOOM = Object.freeze({ largeRelics: 2, relics: 3 });
/** From this alpha up a pixel's own color counts; how many pixels it is carried outward. */
const EDGE_ALPHA = 128;
const EDGE_RINGS = 6;
/** The logos at twice the largest size the app draws them. */
const LOGO_WIDTHS = Object.freeze({ one: 340, two: 320 });
const LOGO_ONE = "images/ui/title_logo/eng.png";
const LOGO_TWO = process.env.STS2_LOGO ?? join(homedir(), "Library/Application Support/Steam/appcache/librarycache/2868840/logo.png");

/** `face`: the square of the 1920 x 1200 painting that holds the climber's head. */
const CLIMBERS = Object.freeze({
  ironclad: Object.freeze({ folder: "ironclad", sheet: "ironclad", face: [940, 40, 760] }),
  silent: Object.freeze({ folder: "theSilent", sheet: "theSilent", face: [1180, 160, 740] }),
  defect: Object.freeze({ folder: "defect", sheet: "defect", face: [1130, 60, 700] }),
  watcher: Object.freeze({ folder: "watcher", sheet: "the_watcher", face: [640, 30, 700] }),
});
/** Run History's icon file -> the room key lib/run-history-icons.js uses. */
const ROOM_ICONS = Object.freeze({
  monster: "monster", elite: "elite", unknown: "event", shop: "shop", chest: "treasure", rest: "rest_site", boss: "boss", bosschest: "boss_treasure",
  unknownMonster: "unknown_monster", unknownShop: "unknown_shop", unknownChest: "unknown_treasure",
});

const scratch = mkdtempSync(join(tmpdir(), "sts1-art-"));
const jar = openJar();

/** @param {string} name */
const folder = (name) => {
  const dir = join(OUT, name);
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  return dir;
};
/** @param {Buffer} bytes @param {string} name */
function onDisk(bytes, name) {
  const file = join(scratch, name.replace(/\W+/g, "_") + name.slice(name.lastIndexOf(".")));
  writeFileSync(file, bytes);
  return file;
}
/** @param {string} from @param {string} to @param {readonly string[]} args */
const toWebp = (from, to, args) => execFileSync("cwebp", [...args, from, "-o", to]);

/** The largest picture the game has of a relic, or "". @param {{ picture: string }} relic */
const relicSource = (relic) => ["largeRelics", "relics"].map((size) => `images/${size}/${relic.picture}`).find((name) => jar.has(name)) ?? "";

/**
 * The square around what a picture shows. The game's relic pictures keep a
 * wide clear margin (a 70 pixel relic on 128), so drawn whole they look lost.
 * @param {string} file @returns {Promise<string[]>} cwebp's -crop
 */
async function cropToContent(file) {
  const png = readFileSync(file);
  const [width, height] = [png.readUInt32BE(16), png.readUInt32BE(20)];
  const { stdout } = await run("ffmpeg", ["-v", "error", "-i", file, "-f", "rawvideo", "-pix_fmt", "rgba", "-"], { encoding: "buffer", maxBuffer: width * height * 4 + 1 });
  const seen = Array.from({ length: width * height }, (_, i) => i).filter((i) => stdout[i * 4 + 3] > SEEN_ALPHA);
  const xs = seen.map((i) => i % width);
  const ys = seen.map((i) => Math.floor(i / width));
  const [left, right, top, bottom] = [xs.reduce((a, b) => Math.min(a, b)), xs.reduce((a, b) => Math.max(a, b)), ys[0], ys[ys.length - 1]];
  const side = Math.min(width, height, Math.ceil(Math.max(right - left, bottom - top) * RELIC_AIR));
  const from = (low, high, limit) => Math.max(0, Math.min(limit - side, Math.round((low + high - side) / 2)));
  return ["-crop", String(from(left, right, width)), String(from(top, bottom, height)), String(side), String(side)];
}

/**
 * Gives see-through pixels the color of the nearest edge, so enlarging the
 * picture does not mix the clear pixels' black into its outline.
 * @param {Buffer} rgba @param {number} width @param {number} height @returns {Buffer} the colors alone, no transparency
 */
function colorsPushedOut(rgba, width, height) {
  const rgb = Buffer.alloc(width * height * 3);
  const isSet = new Uint8Array(width * height);
  for (let i = 0; i < width * height; i++) {
    if (rgba[i * 4 + 3] < EDGE_ALPHA) continue;
    rgba.copy(rgb, i * 3, i * 4, i * 4 + 3);
    isSet[i] = 1;
  }
  for (let ring = 0; ring < EDGE_RINGS; ring++) {
    const found = [];
    for (let i = 0; i < width * height; i++) {
      if (isSet[i]) continue;
      const near = [i % width ? i - 1 : -1, (i + 1) % width ? i + 1 : -1, i - width, i + width].filter((j) => j >= 0 && j < width * height && isSet[j]);
      if (near.length) found.push([i, [0, 1, 2].map((c) => near.reduce((sum, j) => sum + rgb[j * 3 + c], 0) / near.length)]);
    }
    for (const [i, color] of found) { rgb.set(color, i * 3); isSet[i] = 1; }
  }
  return rgb;
}

/**
 * Without its clear margin a relic is about 130 pixels in the game's large
 * files and 62 in its small ones, which a third of them only have. Each is
 * redrawn larger with an edge-following enlarger (xBR), colors and outline
 * apart, so it stays clean where the app shows a relic large.
 * @param {string} file @param {number} zoom @returns {Promise<string>} the larger picture
 */
async function enlarged(file, zoom) {
  const png = readFileSync(file);
  const [width, height] = [png.readUInt32BE(16), png.readUInt32BE(20)];
  const { stdout } = await run("ffmpeg", ["-v", "error", "-i", file, "-f", "rawvideo", "-pix_fmt", "rgba", "-"], { encoding: "buffer", maxBuffer: width * height * 4 + 1 });
  const base = file.replace(/\.png$/, "");
  const raw = ["-f", "rawvideo", "-s", `${width}x${height}`];
  writeFileSync(`${base}.rgb`, colorsPushedOut(stdout, width, height));
  writeFileSync(`${base}.a`, Buffer.from(Array.from({ length: width * height }, (_, i) => stdout[i * 4 + 3])));
  await run("ffmpeg", ["-v", "error", "-y", ...raw, "-pix_fmt", "rgb24", "-i", `${base}.rgb`, ...raw, "-pix_fmt", "gray", "-i", `${base}.a`,
    "-filter_complex", `[0]xbr=4[c];[1]format=rgb24,xbr=4,format=gray[a];[c][a]alphamerge,scale=${width * zoom}:${height * zoom}:flags=lanczos,format=rgba`, "-frames:v", "1", `${base}-large.png`]);
  return `${base}-large.png`;
}

/** @param {ReturnType<typeof readRelics>["relics"]} relics the ones with a picture */
async function writeRelics(relics) {
  const dir = folder("relics");
  const jobs = relics.map((relic) => {
    const source = relicSource(relic);
    return { from: onDisk(jar.read(source), source), to: join(dir, `${relic.slug}.webp`), zoom: RELIC_ZOOM[source.split("/")[1]] };
  });
  await Promise.all(Array.from({ length: AT_ONCE }, async (_, lane) => {
    for (const { from, to, zoom } of jobs.filter((_job, i) => i % AT_ONCE === lane)) {
      const file = await enlarged(from, zoom);
      await run("cwebp", [...ICON_ARGS, ...(await cropToContent(file)), file, "-o", to]);
    }
  }));
}

function writeRooms() {
  const dir = folder("rooms");
  for (const [file, key] of Object.entries(ROOM_ICONS)) {
    const source = `images/ui/runHistory/mapIcons/${file}.png`;
    const big = join(scratch, `${key}-big.png`);
    execFileSync("ffmpeg", ["-v", "error", "-y", "-i", onDisk(jar.read(source), source), "-vf", `scale=iw*${PIXEL_ZOOM}:ih*${PIXEL_ZOOM}:flags=neighbor`, big]);
    execFileSync("cwebp", ["-lossless", "-m", "6", "-quiet", big, "-o", join(dir, `${key}.webp`)]);
  }
}

function writeLogos() {
  const dir = folder("logos");
  const sources = { one: onDisk(jar.read(LOGO_ONE), "logo-one.png"), two: LOGO_TWO };
  for (const [name, from] of Object.entries(sources)) {
    toWebp(from, join(dir, `${name}.webp`), [...ICON_ARGS, "-resize", String(LOGO_WIDTHS[name]), "0"]);
  }
}

function writePaintings() {
  const [paintings, faces, buttons] = ["paintings", "faces", "buttons"].map(folder);
  for (const [key, { face }] of Object.entries(CLIMBERS)) {
    const painting = onDisk(jar.read(`images/ui/charSelect/${key}Portrait.jpg`), `${key}.jpg`);
    toWebp(painting, join(paintings, `${key}.webp`), [...PAINTING_ARGS, "-resize", ...PAINTING_SIZE.map(String)]);
    const [x, y, side] = face.map(String);
    toWebp(painting, join(faces, `${key}.webp`), [...ICON_ARGS, "-crop", x, y, side, side, "-resize", String(FACE_SIZE), String(FACE_SIZE)]);
    toWebp(onDisk(jar.read(`images/ui/charSelect/${key}Button.png`), `${key}Button.png`), join(buttons, `${key}.webp`), ICON_ARGS);
  }
}

async function writeFigures() {
  const dir = folder("characters");
  const { chromium } = createRequire(join(WEB, "..", "package.json"))("playwright");
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    for (const [key, { folder: from, sheet }] of Object.entries(CLIMBERS)) {
      const base = `images/characters/${from}/idle`;
      const triangles = posedTriangles(jar.json(`${base}/skeleton.json`), readAtlas(jar.read(`${base}/skeleton.atlas`).toString("utf8")), ["shadow"]);
      const atlasUrl = `data:image/png;base64,${jar.read(`${base}/${sheet}.png`).toString("base64")}`;
      const drawn = await page.evaluate(drawInPage, { atlasUrl, triangles, zoom: FIGURE_ZOOM });
      toWebp(onDisk(Buffer.from(drawn.url.split(",")[1], "base64"), `${key}-figure.png`), join(dir, `${key}.webp`), ICON_ARGS);
    }
  } finally {
    await browser.close();
  }
}

/** @returns {{ slugs: string[], names: Record<string, string>, facts: Record<string, { color: string, isBasic: boolean }> }} */
function readDrawnCards() {
  const file = join(OUT, "cards-data.json");
  if (!existsSync(file)) return { slugs: [], names: {}, facts: {} };
  const { cards } = JSON.parse(readFileSync(file, "utf8"));
  const drawn = new Set(readdirSync(join(OUT, "cards")).filter((name) => name.endsWith(".webp")).map((name) => name.slice(0, -".webp".length)));
  const entries = Object.entries(cards);
  return {
    slugs: [...drawn].sort(),
    names: Object.fromEntries(entries.map(([slug, card]) => [slug, card.name])),
    facts: Object.fromEntries(entries.map(([slug, card]) => [slug, { color: card.color, isBasic: card.basic === true || card.rarity === "basic" }])),
  };
}

/** Everything but the logos on their own. */
async function build() {
  const { relics, problems } = readRelics(jar);
  if (problems.length > 0) throw new Error(`relics that could not be read:\n  ${problems.join("\n  ")}`);
  const withArt = relics.filter(relicSource);
  const pictured = withArt.map((relic) => relic.slug);
  if (process.argv.includes("--relics")) await writeRelics(withArt);
  else if (!process.argv.includes("--names")) {
    writeLogos();
    writeRooms();
    writePaintings();
    await Promise.all([writeRelics(withArt), writeFigures()]);
  }
  const cards = readDrawnCards();
  const bosses = BOSS_FIGHTS.map(slugId);
  writeFileSync(join(OUT, "manifest.json"), `${JSON.stringify({ version: 1, cards: cards.slugs, relics: pictured.sort(), characters: Object.keys(CLIMBERS), potions: [], bosses: [] })}\n`);
  writeFileSync(join(OUT, "labels.json"), `${JSON.stringify({
    version: 1,
    cards: cards.names,
    cardFacts: cards.facts,
    relics: Object.fromEntries(relics.map((r) => [r.slug, r.name])),
    relicInfo: Object.fromEntries(relics.filter((r) => r.effect).map((r) => [r.slug, { rarity: r.rarity, effect: r.effect }])),
    potions: readPotionNames(jar),
    bosses: readFightNames(jar),
    bossFights: bosses,
  })}\n`);
  console.info(`sts1 art: ${pictured.length} of ${relics.length} relics, ${cards.slugs.length} card faces, ${Object.keys(CLIMBERS).length} climbers`);
  const without = relics.filter((r) => !pictured.includes(r.slug)).map((r) => r.id);
  if (without.length > 0) console.info(`no picture for: ${without.join(", ")}`);
}

try {
  if (process.argv.includes("--logos")) writeLogos();
  else await build();
} finally {
  jar.close();
  rmSync(scratch, { recursive: true, force: true });
}
