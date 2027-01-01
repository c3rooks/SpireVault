#!/usr/bin/env node
/**
 * The act map's boss drawings for the live run view (Web/lib/live-run-view.js),
 * from the installed game. Most are a plain picture; a few are a small skeleton
 * the game moves, put together here the way it stands at rest.
 *
 * Every file is one square with the ink in its middle, its longer side always
 * the same length, so each boss sits alike on the map and beside its name. The
 * ink is white: the page colors it, as the game does.
 *
 *   node scripts/build-boss-map-art.mjs [path/to/Slay the Spire 2.pck]
 *
 * Needs Playwright (the game keeps these in a GPU format, read by WebGL).
 * Writes Web/assets/sts2/map-game/boss-<name>-v<N>.webp. /assets is cached as
 * immutable, so a changed picture needs a new VERSION.
 */

import { chromium } from "playwright";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { imageDataUrl, loadImage, openPck, pckPathFromArgs } from "./sts2-pck/pck.mjs";
import { readAtlas } from "./spine/atlas.mjs";
import { partsOf, startOf } from "./spine/pose.mjs";
import { readBinarySkeleton } from "./spine/skel-binary.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const ASSETS = join(HERE, "..", "Web", "assets", "sts2");
const OUT_DIR = join(ASSETS, "map-game");
const VERSION = 1;
/** The square, and the longer side of the ink in it. */
const SIZE = 320;
const INK = 312;

const PLAIN = ["aeonglass", "kaiser_crab", "knowledge_demon", "lagavulin_matriarch", "soul_fysh", "test_subject", "the_kin", "vantom", "waterfall_giant"];
const MOVING = ["ceremonial_beast", "queen", "the_insatiable"];
/** Gone from today's game, still in older saves: from the picture the app already had. */
const KEPT = ["doormaker"];

/** @param {import("playwright").Page} page @param {ReturnType<typeof openPck>} pck @param {string} name */
async function assembled(page, pck, name) {
  const folder = `animations/map/${name}_boss`;
  const imported = (path) => /path="res:\/\/([^"]+)"/.exec(pck.text(`${path}.import`))[1];
  const atlas = readAtlas(JSON.parse(pck.text(imported(`${folder}/${name}_boss_node.atlas`))).atlas_data);
  const resting = readBinarySkeleton(pck.get(imported(`${folder}/${name}_boss_node.skel`)));
  const { parts, missing } = partsOf(startOf(resting, "animation"), atlas, { skins: ["normal"], leaveOut: /^$/ });
  if (missing.length > 0) throw new Error(`${name}: no picture for ${missing.join(", ")} (did the game change it?)`);
  const pages = {};
  for (const sheet of atlas.pages.keys()) pages[sheet] = await imageDataUrl(page, loadImage(pck, `${folder}/${sheet}`));
  const { webp } = await page.evaluate((given) => globalThis.drawFoe(given), { parts, pages, box: SIZE * 3, oversample: 1 });
  return `data:image/webp;base64,${webp}`;
}

/**
 * Runs in the page: white ink, centered in the square. The game's shader reads
 * a moving boss by channel (red is the bare parchment, blue the ink).
 * @param {{ src: string, isByChannel: boolean, size: number, ink: number }} job
 */
async function centeredInPage({ src, isByChannel, size, ink }) {
  const img = new Image();
  img.src = src;
  await img.decode();
  const flat = new OffscreenCanvas(img.naturalWidth, img.naturalHeight);
  const ctx = flat.getContext("2d", { willReadFrequently: true });
  ctx.drawImage(img, 0, 0);
  const pixels = ctx.getImageData(0, 0, flat.width, flat.height);
  const { data } = pixels;
  let [l, t, r, b] = [flat.width, flat.height, 0, 0];
  for (let i = 0; i < data.length; i += 4) {
    if (isByChannel) data[i + 3] = Math.round((data[i + 3] * data[i + 2]) / 255);
    data[i] = data[i + 1] = data[i + 2] = 255;
    if (data[i + 3] <= 40) continue;
    const [x, y] = [(i / 4) % flat.width, Math.floor(i / 4 / flat.width)];
    [l, r, t, b] = [Math.min(l, x), Math.max(r, x), Math.min(t, y), Math.max(b, y)];
  }
  ctx.putImageData(pixels, 0, 0);
  const [w, h] = [r - l + 1, b - t + 1];
  const scale = ink / Math.max(w, h);
  const [endW, endH] = [Math.round(w * scale), Math.round(h * scale)];
  const small = await createImageBitmap(flat, l, t, w, h, { resizeWidth: endW, resizeHeight: endH, resizeQuality: "high" });
  const square = new OffscreenCanvas(size, size);
  square.getContext("2d").drawImage(small, Math.round((size - endW) / 2), Math.round((size - endH) / 2));
  const bytes = new Uint8Array(await (await square.convertToBlob({ type: "image/webp", quality: 0.92 })).arrayBuffer());
  return { webp: btoa(Array.from(bytes, (byte) => String.fromCharCode(byte)).join("")), inkWidth: endW, inkHeight: endH, scale };
}

async function main() {
  const pck = openPck(pckPathFromArgs());
  const browser = await chromium.launch();
  try {
    mkdirSync(OUT_DIR, { recursive: true });
    const page = await browser.newPage();
    await page.addScriptTag({ path: join(HERE, "spine", "draw-in-page.js") });
    const sources = [
      ...PLAIN.map((name) => ({ name, isByChannel: false, load: () => imageDataUrl(page, loadImage(pck, `images/map/placeholder/${name}_boss_icon.png`)) })),
      ...MOVING.map((name) => ({ name, isByChannel: true, load: () => assembled(page, pck, name) })),
      ...KEPT.map((name) => ({ name, isByChannel: false, load: async () => `data:image/webp;base64,${readFileSync(join(ASSETS, "bosses", `${name}.webp`)).toString("base64")}` })),
    ];
    for (const { name, isByChannel, load } of sources) {
      const { webp, inkWidth, inkHeight, scale } = await page.evaluate(centeredInPage, { src: await load(), isByChannel, size: SIZE, ink: INK });
      const bytes = Buffer.from(webp, "base64");
      writeFileSync(join(OUT_DIR, `boss-${name}-v${VERSION}.webp`), bytes);
      process.stdout.write(`boss-${name}-v${VERSION}.webp  ink ${inkWidth}x${inkHeight} (x${scale.toFixed(2)})  ${bytes.length} bytes\n`);
    }
  } finally {
    await browser.close();
    pck.close();
  }
}

main().catch((error) => {
  process.stderr.write(`build-boss-map-art failed: ${error instanceof Error ? error.message : String(error)}\n`);
  process.exit(1);
});
