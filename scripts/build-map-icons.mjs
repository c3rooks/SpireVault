#!/usr/bin/env node
/**
 * The act map's pictures for the live run view (Web/lib/live-run-view.js),
 * copied straight out of the installed game, untouched:
 *
 *   room marks        monster, elite, rest, shop, chest, unknown   128 px, inked in color
 *   visited circle    the hand-drawn ring the game puts round a room you entered   192 px, white (tinted on the page)
 *   ancients          the act's start node (Neow, Darv, ...)       278 px (208 when that is all there is), white
 *   markers           each climber's "you are here" pin             49 x 64 px
 *
 * Boss pictures are not here: the game keeps those in a GPU format, and the
 * app already ships the same boss art (Web/assets/sts2/bosses/).
 *
 *   node scripts/build-map-icons.mjs
 *   node scripts/build-map-icons.mjs "/path/to/Slay the Spire 2.pck"
 *
 * Writes Web/assets/sts2/map-game/<name>-v<N>.webp. /assets is cached as
 * immutable, so a changed picture needs a new VERSION.
 */

import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { loadImage, openPck, pckPathFromArgs } from "./sts2-pck/pck.mjs";

const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const OUT_DIR = join(REPO_ROOT, "Web", "assets", "sts2", "map-game");
const VERSION = 1;

const ROOMS = ["monster", "elite", "rest", "shop", "chest", "unknown"];
const CLIMBERS = ["ironclad", "silent", "defect", "regent", "necrobinder", "fool"];
const ANCIENTS = ["neow", "darv", "nonupeipe", "orobas", "pael", "tanx", "tezcatara", "vakuu", "zlatir"];

/** @type {Array<{ name: string, sources: string[], size?: [number, number] }>} */
const PICTURES = [
  ...ROOMS.map((room) => ({ name: room, sources: [`images/packed/common_ui/map/icons/map_${room}.png`], size: [128, 128] })),
  { name: "circle", sources: ["images/compressed_ui/map_circle_4.png"], size: [192, 192] },
  ...CLIMBERS.map((climber) => ({ name: `marker-${climber}`, sources: [`images/packed/map/icons/map_marker_${climber}.png`] })),
  ...ANCIENTS.map((ancient) => ({
    name: `ancient-${ancient}`,
    sources: [`images/packed/map/ancients/ancient_node_${ancient}.png`, `images/packed/common_ui/map/ancients/ancient_node_${ancient}.png`],
  })),
];

/** A picture from the pack, or null when this path is not in it (the next source is tried). */
function tryLoad(pck, source) {
  try { return loadImage(pck, source); } catch { return null; }
}

function main() {
  const pck = openPck(pckPathFromArgs());
  try {
    mkdirSync(OUT_DIR, { recursive: true });
    for (const picture of PICTURES) {
      const image = picture.sources.map((source) => tryLoad(pck, source)).find((img) => img && img.kind === "webp");
      if (!image) throw new Error(`${picture.name}: no WebP texture at ${picture.sources.join(" or ")} (did the game move it?)`);
      if (picture.size && (image.width !== picture.size[0] || image.height !== picture.size[1])) {
        throw new Error(`${picture.name}: expected ${picture.size.join("x")}, found ${image.width}x${image.height} (did the game change it?)`);
      }
      const out = join(OUT_DIR, `${picture.name}-v${VERSION}.webp`);
      writeFileSync(out, image.bytes);
      process.stdout.write(`${out.replace(`${REPO_ROOT}/`, "")}  ${image.width}x${image.height}  ${image.bytes.length} bytes\n`);
    }
  } finally {
    pck.close();
  }
}

try {
  main();
} catch (error) {
  process.stderr.write(`build-map-icons failed: ${error instanceof Error ? error.message : String(error)}\n`);
  process.exit(1);
}
