#!/usr/bin/env node
/**
 * Writes a picture of every enemy, for the floors of a run (Web/lib/run-floor.js).
 *
 * Neither game has such pictures: an enemy is a skeleton and a page of parts,
 * put together while the game runs. This puts each one together the same way,
 * standing as its idle animation starts, and keeps that. Names come from the
 * games too. Web/lib/foes.js and Web/lib/sts1-foes.js are written next to them.
 *
 * An asset build, run by hand after a game patch: it needs both games
 * installed and Playwright.
 *
 *   node scripts/build-foe-art.mjs [path/to/Slay the Spire 2.pck]
 *
 * Files under /assets are cached for a year, so a redraw needs a new VERSION.
 */

import { chromium } from "playwright";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { openJar } from "../Web/scripts/sts1-cards-jar.mjs";
import { loadImage, loadLocalization, openPck, pckPathFromArgs } from "./sts2-pck/pck.mjs";
import { readAtlas } from "./spine/atlas.mjs";
import { ALWAYS_OUT, FIGHTS_ONE, FIGHTS_TWO, FOES_ONE, LAYERED_ONE, NO_PICTURE_TWO, STAGING_TWO } from "./spine/foes.mjs";
import { partsOf, startOf } from "./spine/pose.mjs";
import { readBinarySkeleton } from "./spine/skel-binary.mjs";
import { readJsonSkeleton } from "./spine/skel-json.mjs";

const VERSION = 1;
const HERE = dirname(fileURLToPath(import.meta.url));
const WEB = join(HERE, "..", "Web");
const DIR_NAME = `foes-v${VERSION}`;
/** The longer side of a picture: twice what the floor panel shows it at. */
const BOX = 320;
/** Drawn this much larger first, so edges come out smooth. */
const OVERSAMPLE = 3;
/** Test creatures, and players' own companions. */
const NOT_A_FOE = /^(MOCK_|DEPRECATED_|BIG_DUMMY$|ATTACK_MOVE|BATTLE_FRIEND|BYRDPIP$|OSTY$|PAELS_LEGION$|THE_ADVERSARY|BYRDONIS_NEST$)/;

/** @param {string} kind @param {Buffer} bytes */
const dataUrl = (kind, bytes) => `data:image/${kind};base64,${bytes.toString("base64")}`;
/** @param {string} scene */
const resourcePaths = (scene) => [...scene.matchAll(/path="res:\/\/([^"]+)"/g)].map((m) => m[1]);

/** One enemy of the second game, ready to draw. @param {ReturnType<typeof openPck>} pck @param {string} scene */
function stagedTwo(pck, scene) {
  const staging = STAGING_TWO[scene] ?? {};
  const data = resourcePaths(pck.text(`scenes/creature_visuals/${staging.like ?? scene}.tscn`))
    .find((path) => path.endsWith(".tres") && pck.has(path) && pck.text(path).slice(0, 200).includes("SpineSkeletonDataResource"));
  if (!data) return null;
  const files = resourcePaths(pck.text(data));
  const [atlasPath, skeletonPath] = [files.find((f) => f.endsWith(".atlas")), files.find((f) => f.endsWith(".skel"))];
  const imported = (path) => /path="res:\/\/([^"]+)"/.exec(pck.text(`${path}.import`))[1];
  const atlas = readAtlas(JSON.parse(pck.text(imported(atlasPath))).atlas_data);
  const resting = readBinarySkeleton(pck.get(imported(skeletonPath)));
  const names = [...resting.animations.keys()];
  const idle = staging.idle === null ? null : ["idle_loop", "idle_loop1", "awake_loop", "body/idle_loop"].find((name) => names.includes(name));
  const pages = Object.fromEntries([...atlas.pages.keys()].map((page) => {
    const image = loadImage(pck, atlasPath.replace(/[^/]+$/, page));
    if (!image || image.kind === "vram") throw new Error(`${scene}: no plain texture for ${page}`);
    return [page, dataUrl(image.kind, image.bytes)];
  }));
  return { atlas, pages, staging, skeleton: idle ? startOf(resting, idle) : resting };
}

/** One enemy of the first game. @param {ReturnType<typeof openJar>} jar @param {string} dir @param {string} idle */
function stagedOne(jar, dir, idle) {
  const root = dir.startsWith("npcs") ? `images/${dir}` : `images/monsters/${dir}`;
  const base = jar.has(`${root}/skeleton.json`) ? `${root}/skeleton` : root;
  const atlas = readAtlas(jar.read(`${base}.atlas`).toString("utf8"));
  const folder = base.replace(/[^/]+$/, "");
  return {
    atlas, staging: {}, skeleton: startOf(readJsonSkeleton(jar.json(`${base}.json`)), idle),
    pages: Object.fromEntries([...atlas.pages.keys()].map((page) => [page, dataUrl("png", jar.read(`${folder}${page}`))])),
  };
}

/** @param {{ atlas: any, pages: Record<string, string>, staging: import("./spine/foes.mjs").Staging, skeleton: any }} staged */
function sheetOf({ atlas, pages, staging, skeleton }) {
  const { parts } = partsOf(skeleton, atlas, { skins: [...(staging.skins ?? []), "normal"], leaveOut: ALWAYS_OUT });
  const kept = parts.filter((part) => !staging.leaveOut?.test(part.slot));
  if (kept.length === 0) throw new Error("nothing to draw");
  return { parts: staging.isSolid ? kept.map((part) => ({ ...part, blend: 0, color: [1, 1, 1, 1] })) : kept, pages, box: BOX, oversample: OVERSAMPLE };
}

/** Whole pictures one over another, as a sheet. @param {ReturnType<typeof openJar>} jar @param {{ dir: string, layers: string[] }} foe */
function layeredSheet(jar, { dir, layers }) {
  const square = { xy: [-1, -1, -1, 1, 1, 1, 1, -1], uv: [0, 1, 0, 0, 1, 0, 1, 1], tri: [0, 1, 2, 2, 3, 0], color: [1, 1, 1, 1], blend: 0 };
  return { parts: layers.map((page) => ({ ...square, page })), pages: Object.fromEntries(layers.map((page) => [page, dataUrl("png", jar.read(`${dir}/${page}.png`))])), box: BOX, oversample: 1 };
}

const MODULE_HEAD = (what) => `// GENERATED by scripts/build-foe-art.mjs: do not edit by hand.
//
// ${what}
`;
const asRows = (entries) => `{\n${entries.map(([key, value]) => `  ${JSON.stringify(key)}: ${JSON.stringify(value)},`).join("\n")}\n}`;

/** @param {string} game @param {Array<[string, [string, number, number]|[string]]>} foes @param {string} rest */
const moduleSource = (game, what, foes, rest) => `${MODULE_HEAD(what)}
const DIR = "/assets/${game}/${DIR_NAME}";
/** id -> [name, picture width, picture height]; only a name when there is no picture. @type {Readonly<Record<string, [string, number?, number?]>>} */
const FOES = Object.freeze(${asRows(foes)});

/** @typedef {{ id: string, label: string, src: string|null, width: number, height: number }} Foe */

/** @param {string} id "phrog_parasite" @returns {Foe|null} null for one the app does not know */
export function foe(id) {
  if (!Object.prototype.hasOwnProperty.call(FOES, id)) return null;
  const [label, width = 0, height = 0] = FOES[id];
  return { id, label, src: width > 0 ? \`\${DIR}/\${id}.webp\` : null, width, height };
}
${rest}`;

/** Runs the jobs on a few pages at once. @template T @param {any} browser @param {T[]} jobs @param {(page: any, job: T) => Promise<void>} run */
async function onPages(browser, jobs, run) {
  const queue = [...jobs];
  await Promise.all(Array.from({ length: 4 }, async () => {
    const page = await browser.newPage();
    await page.addScriptTag({ path: join(HERE, "spine", "draw-in-page.js") });
    for (let job = queue.shift(); job; job = queue.shift()) await run(page, job);
    await page.close();
  }));
}

/** Draws, saves and measures. @param {any} page @param {any} sheet @param {string} file @returns {Promise<[number, number]>} */
async function draw(page, sheet, file) {
  const { webp, width, height } = await page.evaluate((given) => globalThis.drawFoe(given), sheet);
  writeFileSync(file, Buffer.from(webp, "base64"));
  return [width, height];
}

/** @param {any} browser @param {string} out */
async function buildTwo(browser, out) {
  const pck = openPck(pckPathFromArgs());
  const words = loadLocalization(pck, "monsters");
  const named = (id) => words[`${id}.name`];
  const segments = ["FRONT", "MIDDLE", "BACK"].map((part) => [`DECIMILLIPEDE_SEGMENT_${part}`, named("DECIMILLIPEDE_SEGMENT")]);
  const all = [...Object.keys(words).map((key) => /^([A-Z0-9_]+)\.name$/.exec(key)?.[1]).filter((id) => id && !NOT_A_FOE.test(id)).map((id) => [id, named(id)]), ...segments];
  /** @type {Array<[string, any]>} */
  const rows = [];
  await onPages(browser, all, async (page, [id, name]) => {
    const key = id.toLowerCase();
    const label = name.replace(/ #C\{Count\}$/, "");
    const staged = pck.has(`scenes/creature_visuals/${key}.tscn`) && !NO_PICTURE_TWO.has(key) ? stagedTwo(pck, key) : null;
    if (!staged) { rows.push([key, [label]]); return; }
    try { rows.push([key, [label, ...await draw(page, sheetOf(staged), join(out, `${key}.webp`))]]); }
    catch (error) { throw new Error(`${key}: ${error.message}`); }
  });
  pck.close();
  return rows.sort(([a], [b]) => a.localeCompare(b));
}

/** @param {any} browser @param {string} out */
async function buildOne(browser, out) {
  const jar = openJar();
  const words = jar.json("localization/eng/monsters.json");
  /** @type {Array<[string, any]>} */
  const rows = [];
  await onPages(browser, Object.entries(FOES_ONE), async (page, [key, [dir, name, idle]]) => {
    try { rows.push([key, [words[name].NAME, ...await draw(page, sheetOf(stagedOne(jar, dir, idle)), join(out, `${key}.webp`))]]); }
    catch (error) { throw new Error(`${key}: ${error.message}`); }
  });
  await onPages(browser, Object.entries(LAYERED_ONE), async (page, [key, foe]) => {
    rows.push([key, [words[foe.name].NAME, ...await draw(page, layeredSheet(jar, foe), join(out, `${key}.webp`))]]);
  });
  jar.close?.();
  return rows.sort(([a], [b]) => a.localeCompare(b));
}

const FIGHTS_TWO_SOURCE = `
const has = (table, id) => Object.prototype.hasOwnProperty.call(table, id);
/** Fights of more than one kind, as the saves spell the fight. One the game deals at random is not here. */
const FIGHTS = Object.freeze(${asRows(Object.entries(FIGHTS_TWO))});

/** For a run that kept only the fight's name. @param {string} fight "nibbits", "the_kin" @returns {string[]} ids for foe(), empty when the name does not settle it */
export function foesIn(fight) {
  if (has(FIGHTS, fight)) return FIGHTS[fight];
  return [fight, fight.replace(/s$/, "")].filter((id) => has(FOES, id)).slice(0, 1);
}
`;

const FIGHTS_ONE_SOURCE = `
/** Who stands in each fight, as the saves spell the fight. One the game deals at random is not here. */
const FIGHTS = Object.freeze(${asRows(Object.entries(FIGHTS_ONE))});

/** @param {string} fight "3 sentries" @returns {string[]} ids for foe(), empty when the save cannot tell */
export function foesIn(fight) {
  return Object.prototype.hasOwnProperty.call(FIGHTS, fight) ? FIGHTS[fight] : [];
}
`;

async function main() {
  const browser = await chromium.launch({ args: ["--use-gl=angle", "--use-angle=metal", "--ignore-gpu-blocklist"] });
  try {
    const [outOne, outTwo] = ["sts1", "sts2"].map((game) => join(WEB, "assets", game, DIR_NAME));
    for (const dir of [outOne, outTwo]) { rmSync(dir, { recursive: true, force: true }); mkdirSync(dir, { recursive: true }); }
    const two = await buildTwo(browser, outTwo);
    const one = await buildOne(browser, outOne);
    writeFileSync(join(WEB, "lib", "foes.js"), moduleSource("sts2", "The enemies of Slay the Spire 2: how a save spells each, its name and its picture.", two, FIGHTS_TWO_SOURCE));
    writeFileSync(join(WEB, "lib", "sts1-foes.js"), moduleSource("sts1", "The enemies of Slay the Spire, and who stands in each of its fights.", one, FIGHTS_ONE_SOURCE));
    const bare = two.filter(([, row]) => row.length === 1).map(([key]) => key);
    process.stdout.write(`${two.length - bare.length} + ${one.length} enemies drawn; without a picture: ${bare.join(", ") || "none"}\n`);
  } finally {
    await browser.close();
  }
}

main().catch((error) => {
  process.stderr.write(`${error instanceof Error ? error.stack : String(error)}\n`);
  process.exit(1);
});
