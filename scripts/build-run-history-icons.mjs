#!/usr/bin/env node
/**
 * The room icons for a run's act path, from the installed game's own Run
 * History screen (images/ui/run_history/): enemy, elite, merchant, rest,
 * treasure, "?" (and the "?" rooms that turned out to be a fight, an elite, a
 * shop or a chest), each Ancient, each boss. Runs without a known boss use the
 * gold crown from the game's score screen.
 *
 * The game ships these at 128px (rooms), 88px (Ancients, bosses) and 48px
 * (the crown), too small to stay sharp in the run sheet on a retina screen.
 * So each one is upscaled once (Higgsfield's upscaler) and then pinned back to
 * the game's pixels: the build shrinks the upscale to the game's size,
 * compares it with the game file, pushes the difference back up and repeats
 * (back-projection). The result keeps the upscaler's clean edges, but shrunk
 * to the game's size it IS the game's icon (the build fails if any icon is off
 * by more than MAX_MEAN_ERROR). Without that step the upscaler redrew small
 * details, such as Tanx's brown pupils turning black.
 *
 * Steps (the upscale in the middle is done by hand, outside this script):
 *   1. node scripts/build-run-history-icons.mjs --prep <dir>
 *        writes <dir>/sheet-color.png, sheet-alpha.png and sheet.json: every
 *        icon on one sheet, its colours pushed past its edges (the upscaler
 *        returns no transparency), and its transparency as a second sheet.
 *   2. Upscale both sheets to 4K (Higgsfield upscale_image, resolution "4k").
 *      Save them as <dir>/up-color.png and <dir>/up-alpha.png.
 *   3. node scripts/build-run-history-icons.mjs --masters <dir>
 *        cuts the upscaled sheets into scripts/stage-art/run-history/.
 *   4. node scripts/build-run-history-icons.mjs
 *        masters + game files -> Web/assets/sts2/run-history-v<N>/*.webp and
 *        Web/lib/run-history-icons.js (names from the game's own text).
 *
 * Pass a .pck path to read another install. /assets is cached as immutable,
 * so changed pictures need a new VERSION.
 */

import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { arg, imageDataUrl, loadImage, loadLocalization, openPck, pckPathFromArgs } from "./sts2-pck/pck.mjs";
import { iconToolsInPage } from "./run-history-icons/canvas.mjs";

const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const VERSION = 1;
const OUT_DIR_NAME = `run-history-v${VERSION}`;
const OUT_DIR = join(REPO_ROOT, "Web", "assets", "sts2", OUT_DIR_NAME);
const MODULE_FILE = join(REPO_ROOT, "Web", "lib", "run-history-icons.js");
const MASTER_DIR = join(REPO_ROOT, "scripts", "stage-art", "run-history");
/** Output size as a multiple of the game file: 128 -> 256, 88 -> 264, 48 -> 240. */
const SCALE = Object.freeze({ 128: 2, 88: 3, 48: 5 });
/** Masters keep twice the output size so a rebuild can shrink cleanly. */
const MASTER_FACTOR = 2;
/** Largest allowed mean difference (0-255) between a built icon shrunk to the game's size and the game file. */
const MAX_MEAN_ERROR = 1;
const BACK_PROJECTION_PASSES = 12;
const WEBP_ARGS = ["-quiet", "-q", "92", "-alpha_q", "100", "-m", "6", "-sharp_yuv"];
const RUN_HISTORY = "images/ui/run_history";
/** Output name -> game file. Every run-history icon, minus the outlines (the game's hover glow). */
const EXTRA_ICONS = Object.freeze({ boss: "images/ui/game_over_screen/score_boss.png" });
/** The game's map legend names for each room icon. */
const ROOM_LABEL_KEYS = Object.freeze({
  monster: "LEGEND_ENEMY", elite: "LEGEND_ELITE", shop: "LEGEND_MERCHANT", rest_site: "LEGEND_REST",
  treasure: "LEGEND_TREASURE", event: "LEGEND_UNKNOWN", ancient: "LEGEND_ANCIENT", boss: "LEGEND_BOSS",
});

/** name -> game file for every icon this build ships. */
function iconSources(pck) {
  const sources = new Map();
  for (const path of pck.files.keys()) {
    const match = path.match(new RegExp(`^${RUN_HISTORY}/([a-z0-9_]+)\\.png\\.import$`));
    if (match && !match[1].endsWith("_outline")) sources.set(match[1], `${RUN_HISTORY}/${match[1]}.png`);
  }
  for (const [name, source] of Object.entries(EXTRA_ICONS)) sources.set(name, source);
  return new Map([...sources].sort(([a], [b]) => a.localeCompare(b)));
}

/** name -> PNG data URL of the game's icon, decoded in the page. */
async function gameIcons(pck, page) {
  const icons = new Map();
  for (const [name, source] of iconSources(pck)) {
    const image = loadImage(pck, source);
    if (!image) throw new Error(`${source}: no readable texture in the pack`);
    if (!SCALE[image.width] || image.width !== image.height) {
      throw new Error(`${source}: ${image.width}x${image.height} is not a size this build knows (did the game change it?)`);
    }
    icons.set(name, { url: await imageDataUrl(page, image), size: image.width });
  }
  return icons;
}

const dataUrl = (file) => `data:image/${file.endsWith(".webp") ? "webp" : "png"};base64,${readFileSync(file).toString("base64")}`;
const writeDataUrl = (file, url) => writeFileSync(file, Buffer.from(url.split(",")[1], "base64"));

function encodeWebp(png, workDir, name) {
  const source = join(workDir, `${name}.png`);
  const target = join(workDir, `${name}.webp`);
  writeFileSync(source, png);
  execFileSync("cwebp", [...WEBP_ARGS, source, "-o", target]);
  return readFileSync(target);
}

async function prep(page, icons, dir) {
  mkdirSync(dir, { recursive: true });
  const sheet = await page.evaluate(iconToolsInPage, { op: "prep", icons: [...icons].map(([name, icon]) => ({ name, ...icon })) });
  writeDataUrl(join(dir, "sheet-color.png"), sheet.color);
  writeDataUrl(join(dir, "sheet-alpha.png"), sheet.alpha);
  writeFileSync(join(dir, "sheet.json"), `${JSON.stringify({ width: sheet.width, layout: sheet.layout }, null, 1)}\n`);
  process.stdout.write(`${dir}/sheet-color.png + sheet-alpha.png (${sheet.width}px, ${sheet.layout.length} icons): upscale both to 4K, save as up-color.png / up-alpha.png\n`);
}

async function masters(page, dir) {
  const { width, layout } = JSON.parse(readFileSync(join(dir, "sheet.json"), "utf8"));
  const cuts = await page.evaluate(iconToolsInPage, {
    op: "cut", color: dataUrl(join(dir, "up-color.png")), alpha: dataUrl(join(dir, "up-alpha.png")),
    width, layout: layout.map((item) => ({ ...item, out: item.size * SCALE[item.size] * MASTER_FACTOR })),
  });
  mkdirSync(MASTER_DIR, { recursive: true });
  const workDir = mkdtempSync(join(tmpdir(), "run-history-"));
  try {
    for (const cut of cuts) {
      writeFileSync(join(MASTER_DIR, `${cut.name}-color.webp`), encodeWebp(Buffer.from(cut.color.split(",")[1], "base64"), workDir, `${cut.name}-color`));
      writeDataUrl(join(workDir, `${cut.name}-alpha.png`), cut.alpha);
      execFileSync("cwebp", ["-quiet", "-lossless", "-z", "9", join(workDir, `${cut.name}-alpha.png`), "-o", join(MASTER_DIR, `${cut.name}-alpha.webp`)]);
    }
  } finally {
    rmSync(workDir, { recursive: true, force: true });
  }
  process.stdout.write(`${cuts.length} masters in scripts/stage-art/run-history/\n`);
}

/** Game names: room legend titles, Ancients, bosses. */
function labels(pck, names) {
  const map = loadLocalization(pck, "map");
  const ancientsText = loadLocalization(pck, "ancients");
  const encounters = loadLocalization(pck, "encounters");
  const rooms = {};
  for (const [name, key] of Object.entries(ROOM_LABEL_KEYS)) {
    const title = map[`${key}.title`];
    if (!title) throw new Error(`map.json has no ${key}.title`);
    rooms[name] = title;
  }
  const titles = (table, pattern) => Object.fromEntries(Object.entries(table)
    .map(([key, value]) => [key.match(pattern)?.[1], value])
    .filter(([id, value]) => id && typeof value === "string")
    .map(([id, value]) => [id.toLowerCase(), value]));
  const ancients = titles(ancientsText, /^([A-Z0-9_]+)\.title$/);
  delete ancients.error;
  delete ancients.proceed;
  const bosses = titles(encounters, /^([A-Z0-9_]+_BOSS)\.title$/);
  // Icons the game draws but has no name for yet (an unreleased boss).
  for (const name of names) {
    if (name.endsWith("_boss") && !bosses[name]) bosses[name] = name.replace(/_boss$/, "").split("_").map((w) => w[0].toUpperCase() + w.slice(1)).join(" ");
  }
  return { rooms, ancients, bosses };
}

function moduleSource(names, text) {
  const json = (value) => JSON.stringify(value);
  return `// GENERATED by scripts/build-run-history-icons.mjs — do not edit by hand.
//
// The game's own Run History room icons for a run's act path: rooms, the "?"
// rooms that turned out to be a fight / elite / shop / chest, each Ancient and
// each boss, upscaled and pinned back to the game's pixels. Names are the
// game's own (map legend, Ancients, encounters).

export const RUN_HISTORY_ART = Object.freeze({
  dir: "/assets/sts2/${OUT_DIR_NAME}",
  icons: Object.freeze(new Set(${json(names)})),
  rooms: Object.freeze(${json(text.rooms)}),
  ancients: Object.freeze(${json(text.ancients)}),
  bosses: Object.freeze(${json(text.bosses)}),
});

/** pathByAct room type -> icon, for runs read without room detail (the Steam copy, older saves). */
const TYPE_ICON = Object.freeze({ combat: "monster", elite: "elite", shop: "shop", rest: "rest_site", event: "event", chest: "treasure", boss: "boss", unknown: "event" });
/** A "?" room's icon -> the room it turned out to be. */
const UNKNOWN_HELD = Object.freeze({ unknown_monster: "monster", unknown_elite: "elite", unknown_shop: "shop", unknown_treasure: "treasure" });
/** Legend order of the plain room icons; Ancients and bosses follow in path order. */
export const ROOM_ICON_ORDER = Object.freeze(["monster", "elite", "event", "unknown_monster", "unknown_elite", "unknown_shop", "unknown_treasure", "shop", "treasure", "rest_site", "ancient", "boss"]);

const titleCase = (id) => id.split("_").filter(Boolean).map((w) => w[0].toUpperCase() + w.slice(1)).join(" ");

/**
 * The icon and name for one room of a run's path.
 * \`node.room\` is the game's own key from the save (lib/sts2-run-parser.js):
 * a map point type, "unknown_" + what a "?" room held, an Ancient or a boss.
 * @param {{ type?: string, room?: string }} node
 * @returns {{ key: string, src: string, label: string, kind: string }}
 *   kind: "ancient", "boss" or the room type, for counting rooms by kind.
 */
export function roomArt(node) {
  const { dir, icons, rooms, ancients, bosses } = RUN_HISTORY_ART;
  const type = typeof node?.type === "string" ? node.type : "unknown";
  const room = typeof node?.room === "string" && /^[a-z0-9_]+$/.test(node.room) ? node.room : "";
  const art = (key, label, kind) => ({ key, src: \`\${dir}/\${key}.webp\`, label, kind });
  if (type === "boss") {
    const name = room && room !== "boss" ? bosses[room] || titleCase(room.replace(/_boss$/, "")) : "";
    return art(icons.has(room) ? room : "boss", name ? \`\${rooms.boss}: \${name}\` : rooms.boss, "boss");
  }
  if (UNKNOWN_HELD[room] && icons.has(room)) return art(room, \`\${rooms.event}: \${rooms[UNKNOWN_HELD[room]]}\`, type);
  if (room in rooms && icons.has(room)) return art(room, rooms[room], room === "ancient" ? "ancient" : type);
  // Any other key on an event room is an Ancient (the save names it).
  if (room && type === "event") {
    const name = ancients[room] || titleCase(room);
    return art(icons.has(room) ? room : "ancient", \`\${rooms.ancient}: \${name}\`, "ancient");
  }
  const key = TYPE_ICON[type] || "event";
  return art(key, rooms[key], type);
}
`;
}

async function build(pck, page, icons) {
  const built = [];
  for (const [name, icon] of icons) {
    const color = join(MASTER_DIR, `${name}-color.webp`);
    const alpha = join(MASTER_DIR, `${name}-alpha.webp`);
    if (!existsSync(color) || !existsSync(alpha)) throw new Error(`no master for ${name}: run --prep, upscale, then --masters`);
    const out = await page.evaluate(iconToolsInPage, {
      op: "build", color: dataUrl(color), alpha: dataUrl(alpha), game: icon.url, scale: SCALE[icon.size], passes: BACK_PROJECTION_PASSES,
    });
    built.push({ name, ...out });
  }
  const workDir = mkdtempSync(join(tmpdir(), "run-history-"));
  try {
    for (const item of built) item.webp = encodeWebp(Buffer.from(item.png.split(",")[1], "base64"), workDir, item.name);
    // Check what ships: the encoded file, shrunk to the game's size, against the game file.
    for (const item of built) {
      item.error = await page.evaluate(iconToolsInPage, { op: "measure", built: `data:image/webp;base64,${item.webp.toString("base64")}`, game: icons.get(item.name).url });
    }
  } finally {
    rmSync(workDir, { recursive: true, force: true });
  }
  const worst = built.reduce((a, b) => (b.error > a.error ? b : a));
  const kb = built.reduce((sum, item) => sum + item.webp.length, 0) / 1024;
  process.stdout.write(`${built.length} icons, ${kb.toFixed(0)} KB; worst difference from the game file: ${worst.name} ${worst.error.toFixed(2)}/255\n`);
  if (worst.error > MAX_MEAN_ERROR) throw new Error(`${worst.name} differs from the game's icon by ${worst.error.toFixed(2)}/255 (limit ${MAX_MEAN_ERROR})`);
  if (process.argv.includes("--dry")) return;
  rmSync(OUT_DIR, { recursive: true, force: true });
  mkdirSync(OUT_DIR, { recursive: true });
  for (const item of built) writeFileSync(join(OUT_DIR, `${item.name}.webp`), item.webp);
  const names = built.map((item) => item.name);
  writeFileSync(MODULE_FILE, moduleSource(names, labels(pck, names)));
  process.stdout.write(`wrote Web/assets/sts2/${OUT_DIR_NAME}/ and Web/lib/run-history-icons.js\n`);
}

async function main() {
  const pck = openPck(pckPathFromArgs());
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    const icons = await gameIcons(pck, page);
    if (arg("prep")) await prep(page, icons, arg("prep"));
    else if (arg("masters")) await masters(page, arg("masters"));
    else await build(pck, page, icons);
  } finally {
    await browser.close();
    pck.close();
  }
}

main().catch((error) => {
  process.stderr.write(`build-run-history-icons failed: ${error instanceof Error ? error.message : String(error)}\n`);
  process.exit(1);
});
