#!/usr/bin/env node
/**
 * The iPhone app's icon: the Spire Crest on the night-indigo plate, the same
 * recipe as the web app's home-screen icon (scripts/build-brand-icons.mjs,
 * `touch`: shield 74% of the tile tall). Rendered at 1024 from the 2048
 * master, so it is never drawn past its own size. Opaque, as the App Store
 * requires.
 *
 *   node iOSApp/scripts/build-app-icon.mjs
 */

import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const REPO = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const sharp = createRequire(join(REPO, "Backend", "package.json"))("sharp");

const SIZE = 1024;
const SHIELD_RATIO = 0.74;
const PLATE_INNER = "#2a2163"; // scripts/build-brand-icons.mjs
const PLATE_OUTER = "#120c2c";
const OUT = join(REPO, "iOSApp", "SpireVault", "Assets.xcassets", "AppIcon.appiconset", "AppIcon-1024.png");

const plate = await sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${SIZE}" height="${SIZE}" viewBox="0 0 100 100">
  <defs><radialGradient id="g" cx="50%" cy="40%" r="75%"><stop offset="0" stop-color="${PLATE_INNER}"/><stop offset="1" stop-color="${PLATE_OUTER}"/></radialGradient></defs>
  <rect width="100" height="100" fill="url(#g)"/>
</svg>`)).png().toBuffer();

const master = join(REPO, "scripts", "brand-art", "crest.webp");
const meta = await sharp(master).metadata();
const height = Math.round(SIZE * SHIELD_RATIO);
const width = Math.round((meta.width * height) / meta.height);
const shield = await sharp(master).resize(width, height, { kernel: "lanczos3" }).png().toBuffer();

await sharp(plate)
  .composite([{ input: shield, left: Math.floor((SIZE - width) / 2), top: Math.floor((SIZE - height) / 2) }])
  .flatten({ background: PLATE_OUTER })
  .removeAlpha()
  .png({ compressionLevel: 9 })
  .toFile(OUT);
process.stdout.write(`wrote ${OUT.slice(REPO.length + 1)} (${SIZE}x${SIZE}, master ${meta.width}x${meta.height})\n`);
