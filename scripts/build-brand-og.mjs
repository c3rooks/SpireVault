#!/usr/bin/env node
/**
 * Renders the web app's link preview (Discord, Slack, iMessage, X):
 * the crest, the gold blackletter wordmark and both games' logos over the
 * first game's own painting of the Watcher.
 *
 *   node scripts/build-brand-og.mjs        → Web/assets/og-crest-v<VERSION>.png (1200x630)
 *
 * Run scripts/build-brand-icons.mjs first (it writes the crest this uses).
 * /assets is cached as immutable: bump VERSION, and the og:image and
 * twitter:image URLs that name it (Web/**, run-embed.js), when the picture changes.
 */

import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const REPO = join(dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(join(REPO, "package.json"));
const { chromium } = require("playwright");

const VERSION = 2;
const WIDTH = 1200;
const HEIGHT = 630;
const OUT = join(REPO, "Web", "assets", `og-crest-v${VERSION}.png`);
const asset = (path) => pathToFileURL(join(REPO, "Web", "assets", path)).href;

// The painting is 16:10. At 1200px wide the Watcher stands right of the
// lettering, staff and all, and the dark swirl behind it carries the words.
const html = `<!doctype html><meta charset="utf-8"><style>
@font-face{font-family:"Grenze Gotisch";src:url(${asset("fonts/grenze-gotisch-latin-var-v1.woff2")}) format("woff2");font-weight:100 900}
@font-face{font-family:Figtree;src:url(${asset("fonts/figtree-latin-var-v1.woff2")}) format("woff2");font-weight:300 900}
*{margin:0;box-sizing:border-box}
body{width:${WIDTH}px;height:${HEIGHT}px;overflow:hidden;background:#0f0a22}
.scene{position:absolute;inset:0;background:url(${asset("sts1/paintings/watcher.webp")}) 220px 0/1130px auto no-repeat}
.veil{position:absolute;inset:0;background:linear-gradient(90deg,rgba(15,10,34,1) 18.5%,rgba(15,10,34,.9) 40%,rgba(15,10,34,.5) 58%,rgba(15,10,34,0) 74%),linear-gradient(0deg,rgba(10,6,22,.55),rgba(10,6,22,0) 30%)}
.lockup{position:absolute;left:60px;top:50%;transform:translateY(-50%)}
.name{display:flex;align-items:center;gap:20px}
.crest{width:140px;height:140px;margin-left:-14px;filter:drop-shadow(5px 5px 0 #0a0616)}
h1{font:900 112px/0.9 "Grenze Gotisch",serif;color:#ffd24a;text-shadow:5px 5px 0 #0a0616;transform:rotate(-2deg);transform-origin:left center}
.games{display:flex;gap:18px;margin-top:30px}
.games span{display:grid;place-items:center;width:212px;height:134px;border:3px solid #0a0616;border-radius:18px;background:#241a4a;box-shadow:6px 6px 0 #0a0616}
.games img{height:92px}
.games img.one{height:108px}
p{margin-top:30px;font:800 33px/1.25 Figtree,sans-serif;color:#fff1cf;text-shadow:2px 2px 0 #0a0616}
small{display:block;margin-top:14px;font:700 22px/1 Figtree,sans-serif;letter-spacing:.06em;color:#b7abe0;text-shadow:2px 2px 0 #0a0616}
</style>
<div class="scene"></div><div class="veil"></div>
<div class="lockup">
  <div class="name"><img class="crest" src="${asset("brand/crest-icon-512-v1.png")}" alt=""><h1>SpireVault</h1></div>
  <div class="games"><span><img class="one" src="${asset("sts1/logos/one.webp")}" alt=""></span><span><img src="${asset("sts1/logos/two.webp")}" alt=""></span></div>
  <p>Your runs, win rate and streaks,<br>read from your save folder</p><small>APP.SPIREVAULT.APP</small>
</div>`;

// A file:// page, so it may load the fonts, scene and crest from the repo.
const dir = mkdtempSync(join(tmpdir(), "og-"));
const pagePath = join(dir, "og.html");
writeFileSync(pagePath, html);
const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: WIDTH, height: HEIGHT }, deviceScaleFactor: 1 });
  await page.goto(pathToFileURL(pagePath).href, { waitUntil: "load" });
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: OUT, type: "png" });
  process.stdout.write(`${OUT.slice(REPO.length + 1)}\n`);
} finally {
  await browser.close();
  rmSync(dir, { recursive: true, force: true });
}
