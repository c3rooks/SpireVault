#!/usr/bin/env node
/**
 * SpireVault Sync's Mac icon and the crest in its window, from the 2048 px
 * Spire Crest master (scripts/brand-art/crest.webp). Same plate as the web
 * app's home-screen icon and the iPhone app (night indigo, shield 74% of the
 * plate tall), shaped as a Mac icon: a rounded square 824 px wide on a
 * 1024 px canvas. Every size is rendered from the master, never scaled up.
 *
 *   node SafariExtension/scripts/build-app-icon.mjs
 *
 * Needs `sharp` from Backend/node_modules (`npm --prefix Backend install`);
 * SHARP_FROM=<folder with node_modules/sharp> points elsewhere.
 */

import { createRequire } from "node:module";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const REPO = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const sharp = createRequire(join(process.env.SHARP_FROM || join(REPO, "Backend"), "package.json"))("sharp");

const MASTER = join(REPO, "scripts", "brand-art", "crest.webp");
const ASSETS = join(REPO, "SafariExtension", "App", "Assets.xcassets");
const CANVAS = 1024;
const PLATE = 824; // Apple's macOS icon grid: 824 px body, 100 px margin
const RADIUS = 185;
const SHIELD_RATIO = 0.74;
const PLATE_INNER = "#2a2163"; // scripts/build-brand-icons.mjs
const PLATE_OUTER = "#120c2c";

/** The icon at `size` px: plate, crest and soft shadow, all drawn at that size. */
async function icon(size) {
  const k = size / CANVAS;
  const plate = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${CANVAS} ${CANVAS}">
    <defs>
      <radialGradient id="g" cx="50%" cy="38%" r="72%"><stop offset="0" stop-color="${PLATE_INNER}"/><stop offset="1" stop-color="${PLATE_OUTER}"/></radialGradient>
      <filter id="s" x="-10%" y="-10%" width="120%" height="125%"><feDropShadow dx="0" dy="12" stdDeviation="14" flood-color="#000" flood-opacity="0.35"/></filter>
    </defs>
    <rect x="${(CANVAS - PLATE) / 2}" y="${(CANVAS - PLATE) / 2}" width="${PLATE}" height="${PLATE}" rx="${RADIUS}" fill="url(#g)" filter="url(#s)"/>
  </svg>`);
  const meta = await sharp(MASTER).metadata();
  const height = Math.max(1, Math.round(PLATE * SHIELD_RATIO * k));
  const width = Math.max(1, Math.round((meta.width * height) / meta.height));
  const shield = await sharp(MASTER).resize(width, height, { kernel: "lanczos3" }).png().toBuffer();
  return sharp(plate)
    .composite([{ input: shield, left: Math.floor((size - width) / 2), top: Math.floor((size - height) / 2) }])
    .png({ compressionLevel: 9 })
    .toBuffer();
}

/** The bare shield, `height` px tall, for the window header. */
async function crest(height) {
  const meta = await sharp(MASTER).metadata();
  const width = Math.round((meta.width * height) / meta.height);
  return sharp(MASTER).resize(width, height, { kernel: "lanczos3" }).png({ compressionLevel: 9 }).toBuffer();
}

const SLOTS = [
  ["16x16", "1x", 16], ["16x16", "2x", 32],
  ["32x32", "1x", 32], ["32x32", "2x", 64],
  ["128x128", "1x", 128], ["128x128", "2x", 256],
  ["256x256", "1x", 256], ["256x256", "2x", 512],
  ["512x512", "1x", 512], ["512x512", "2x", 1024],
];

const iconSet = join(ASSETS, "AppIcon.appiconset");
mkdirSync(iconSet, { recursive: true });
const images = [];
for (const [size, scale, px] of SLOTS) {
  const filename = `icon-${px}.png`;
  writeFileSync(join(iconSet, filename), await icon(px));
  images.push({ idiom: "mac", size, scale, filename });
}
const info = { author: "xcode", version: 1 };
writeFileSync(join(iconSet, "Contents.json"), `${JSON.stringify({ images: images.map(({ filename, ...rest }) => ({ ...rest, filename })), info }, null, 2)}\n`);

const crestSet = join(ASSETS, "Crest.imageset");
mkdirSync(crestSet, { recursive: true });
writeFileSync(join(crestSet, "crest@1x.png"), await crest(72));
writeFileSync(join(crestSet, "crest@2x.png"), await crest(144));
writeFileSync(join(crestSet, "Contents.json"), `${JSON.stringify({
  images: [
    { idiom: "universal", scale: "1x", filename: "crest@1x.png" },
    { idiom: "universal", scale: "2x", filename: "crest@2x.png" },
  ],
  info,
}, null, 2)}\n`);
writeFileSync(join(ASSETS, "Contents.json"), `${JSON.stringify({ info }, null, 2)}\n`);
process.stdout.write(`${iconSet}\n${crestSet}\n`);
