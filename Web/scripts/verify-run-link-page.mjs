#!/usr/bin/env node
/**
 * Offline checks for a shared run's page and its link preview:
 *
 *   · functions/r/[id].js + _shared/run-embed.js   what Discord shows
 *   · lib/run-links.js                             making, opening and stopping a link
 *
 * Run: node Web/scripts/verify-run-link-page.mjs   (part of `make preflight`)
 */

import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const WEB = join(dirname(fileURLToPath(import.meta.url)), "..");
const Links = await import(join(WEB, "lib", "run-links.js"));
const { runEmbed } = await import(join(WEB, "functions", "_shared", "run-embed.js"));
const Page = await import(join(WEB, "functions", "r", "[id].js"));
const INDEX = readFileSync(join(WEB, "index.html"), "utf8");

let passed = 0;
async function check(label, fn) {
  try {
    await fn();
    passed++;
  } catch (err) {
    console.error(`\n  FAILED: ${label}\n  ${err.message}\n`);
    process.exitCode = 1;
  }
}

const ID = "ABCDEFGHJKLM";
const LOG = '{"v":1,"d":[["bash+1",0,5]],"l":[],"f":[{"h":[60,80]}]}';
const RUN = { id: "sts2-1", character: "ironclad", ascension: 9, floorReached: 48, won: true, playTimeSeconds: 1831, endedAt: "2026-12-20T10:00:00.000Z", relics: ["vajra", "anchor"], deckAtEnd: ["bash+1", "strike_ironclad"], seed: "ABC123" };
const link = (run = {}, extra = {}) => ({ id: ID, run: { ...RUN, ...run }, hasPicture: true, ...extra });

const realFetch = globalThis.fetch;
async function openPage(id, worker) {
  globalThis.fetch = async (url) => worker(String(url));
  try {
    return await Page.onRequestGet({
      params: { id }, env: {}, request: new Request(`https://app.spirevault.app/r/${id}`),
      next: async () => new Response(INDEX, { headers: { "content-type": "text/html; charset=utf-8", etag: "x" } }),
    });
  } finally { globalThis.fetch = realFetch; }
}
const meta = (html, key) => new RegExp(`<meta ${key} content="([^"]*)"`).exec(html)?.[1];

await check("a win, a fall and a run given up each say so", () => {
  assert.equal(runEmbed(link()).title, "Ironclad beat the Spire at A9");
  assert.equal(runEmbed(link({ won: false, killedBy: "knights", floorReached: 33 })).title, "Ironclad fell on floor 33 at A9");
  assert.equal(runEmbed(link({ won: false, wasAbandoned: true, floorReached: 12, character: "fool", ascension: 0 })).title, "The Fool turned back on floor 12 at A0");
  assert.equal(runEmbed(link({ gameMode: "blitz", ascension: 2 })).title, "Ironclad beat the Spire at A2 in Blitz");
  assert.equal(runEmbed(link({ gameMode: "dread" })).title, "Ironclad beat the Spire in Dread");
});

await check("the facts line reads like a person wrote it", () => {
  assert.equal(runEmbed(link()).description, "Slay the Spire 2 · 48 floors · 30:31 · 2 cards · 2 relics · Seed ABC123. Open it for the path, the deck and every card's floor.");
  assert.ok(runEmbed(link({ won: false, killedBy: "phantasmal_gardeners" })).description.startsWith("Slay the Spire 2 · Slain by Phantasmal Gardeners · 30:31"));
});

await check("a preview names its game: the Silent, the Ironclad and the Defect climb in both", () => {
  const silent = (id) => runEmbed(link({ id, character: "silent" })).description.split(" · ")[0];
  assert.equal(silent("s1-3a9f48fe-35e3"), "Slay the Spire");
  assert.equal(silent("sts2-1766224800"), "Slay the Spire 2");
});

await check("the page carries the run's own preview, and stays out of search engines", async () => {
  const res = await openPage(ID, (url) => { assert.ok(url.endsWith(`/run-links/${ID}`)); return Response.json(link()); });
  const html = await res.text();
  assert.equal(res.status, 200);
  assert.equal(res.headers.get("x-robots-tag"), "noindex");
  assert.equal(res.headers.get("etag"), null);
  assert.equal(meta(html, 'property="og:title"'), "Ironclad beat the Spire at A9");
  assert.equal(meta(html, 'property="og:image"'), `https://app.spirevault.app/api/run-links/${ID}/picture`);
  assert.equal(meta(html, 'name="twitter:image"'), `https://app.spirevault.app/api/run-links/${ID}/picture`);
  assert.equal(meta(html, 'property="og:url"'), `https://app.spirevault.app/r/${ID}`);
  assert.equal(meta(html, 'name="theme-color"'), "#e5533d");
  assert.equal(html.replace(/<meta (property="og:|name="twitter:|name="theme-color)[^>]*>/g, ""), INDEX.replace(/<meta (property="og:|name="twitter:|name="theme-color)[^>]*>/g, ""), "nothing else on the page changes");
});

await check("without a picture the preview shows the app's own, which exists", async () => {
  const image = runEmbed(link({}, { hasPicture: false })).image;
  assert.ok(existsSync(join(WEB, new URL(image).pathname)), image);
});

await check("text from a run cannot break out of a tag", async () => {
  const html = await (await openPage(ID, () => Response.json(link({ seed: '"><script>alert(1)</script>$&' })))).text();
  assert.ok(!html.includes("<script>alert(1)"));
  assert.ok(meta(html, 'property="og:description"').includes("&quot;&gt;&lt;script&gt;alert(1)&lt;/script&gt;$&amp;"));
});

await check("a run by nobody the game knows is a climber, not an error", () => {
  for (const character of ["constructor", "__proto__", "toString"]) assert.match(runEmbed(link({ character, gameMode: "constructor" })).title, /^A climber beat the Spire at A9$/, character);
});

await check("a stopped link and a made-up one are 404 with the plain page; a server that is down still serves the app", async () => {
  const gone = await openPage(ID, () => new Response("{}", { status: 404 }));
  assert.equal(gone.status, 404);
  assert.equal(await gone.text(), INDEX);
  assert.equal((await openPage("nope", () => { throw new Error("asked the server about a made-up id"); })).status, 404);
  assert.equal((await openPage(ID, () => new Response("", { status: 500 }))).status, 200);
  const down = await openPage(ID, () => { throw new Error("down"); });
  assert.equal(await down.text(), INDEX);
  assert.deepEqual([down.headers.get("cache-control"), down.headers.get("x-robots-tag")], ["no-store", "noindex"], "still nobody's to keep or list");
});

await check("only /r/<id> is a shared run", () => {
  assert.equal(Links.sharedRunId(`/r/${ID}`), ID);
  assert.equal(Links.sharedRunId(`/r/${ID}/`), ID);
  for (const path of ["/", "/runs", "/r/", "/r/short", `/r/${ID}/x`, "/r/ABCDEFGHJKL0"]) assert.equal(Links.sharedRunId(path), "", path);
  assert.deepEqual(["/r/short", "/r", "/runs", "/"].map(Links.isSharedRunPath), [true, true, false, false]);
});

await check("a run survives the trip: sent, stored and opened again it is the same run", async () => {
  const run = {
    ...RUN, endedAt: new Date(RUN.endedAt), startedAt: null, log: LOG, sourceFile: "/Users/ana/1.run", modifiers: [], wasAbandoned: false,
    cardPicks: [{ floor: 2, offered: ["poke", "bash"], picked: "poke", source: "combat" }],
    pathByAct: [{ act: 1, nodes: [{ floor: 1, type: "event", room: "neow" }, { floor: 2, type: "combat" }] }], partySize: 1, party: ["ironclad"],
  };
  let sent;
  const made = await Links.createRunLink(run, new Blob(["x"], { type: "image/jpeg" }), { headers: { a: "b" }, fetch: async (url, init) => { sent = init; return Response.json({ id: ID }, { status: 201 }); } });
  assert.deepEqual(made, { ok: true, id: ID });
  assert.ok(!sent.body.get("run").includes("/Users/"), "no file path leaves the device");
  const opened = await Links.loadSharedRun(ID, { fetch: async () => Response.json({ id: ID, run: JSON.parse(sent.body.get("run")), log: sent.body.get("log") }) });
  assert.equal(opened.ok, true);
  for (const field of ["character", "ascension", "floorReached", "won", "relics", "deckAtEnd", "cardPicks", "pathByAct", "seed", "log"]) assert.deepEqual(opened.run[field], run[field], field);
  assert.equal(opened.run.endedAt.getTime(), run.endedAt.getTime());
});

await check("each failure has its own reason", async () => {
  const from = (status, body = {}) => Links.createRunLink(RUN, null, { headers: {}, fetch: async () => Response.json(body, { status }) }).then((r) => r.reason);
  assert.deepEqual([await from(401), await from(429), await from(409, { error: "too_many_links" }), await from(403, { error: "blocked" }), await from(403), await from(500), await from(200, { id: "bad" })], ["signin", "wait", "full", "blocked", "signin", "failed", "failed"]);
  assert.equal((await Links.loadSharedRun(ID, { fetch: async () => new Response("", { status: 404 }) })).reason, "gone");
  assert.equal((await Links.loadSharedRun(ID, { fetch: async () => { throw new Error("offline"); } })).reason, "failed");
});

if (!process.exitCode) console.log(`verify-run-link-page: all ${passed} checks passed`);
