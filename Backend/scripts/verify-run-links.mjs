#!/usr/bin/env node
/**
 * Offline checks for links to one run (src/run-links.ts, run-link-routes.ts).
 * No network and no deployed Worker: the routes run against the real table
 * (run-links-store.ts) on Node's own SQLite.
 *
 *   · anyone can open a link; only a signed-in player can make one, and only
 *     its owner can stop it
 *   · no answer ever carries the owner's Steam ID
 *   · sharing a run again keeps its link; deleting the account ends them all
 *   · runs shared at the same moment all stay stoppable, and limits hold
 *   · nothing but game ids and numbers gets into a shared run
 *   · the operator can stop one player from sharing, and undo it, without
 *     ever seeing who it is
 *   · only a 1200×630 JPEG is stored as a picture, and nothing oversized
 *
 * Run: node scripts/verify-run-links.mjs   (part of `npm run preflight`)
 */

import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname, resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath, pathToFileURL } from "node:url";

const SRC = resolve(dirname(fileURLToPath(import.meta.url)), "..", "src");
const workDir = mkdtempSync(join(tmpdir(), "vault-run-links-"));
process.on("exit", () => rmSync(workDir, { recursive: true, force: true }));
const entry = join(workDir, "entry.ts");
writeFileSync(entry, ["run-links", "run-link-routes", "run-links-store"].map((f) => `export * from ${JSON.stringify(join(SRC, f))};\n`).join(""));
const bundle = join(workDir, "bundle.mjs");
execFileSync("npx", ["esbuild", entry, "--bundle", "--format=esm", "--platform=neutral", `--outfile=${bundle}`, "--log-level=error"], { stdio: "inherit" });
const L = await import(pathToFileURL(bundle).href);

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

const ANA = "76561197960287930";
const BO = "76561197960287931";
const TOKENS = { ana: ANA, bo: BO };

const OPERATOR = "operator-token-for-tests";

/** Node's SQLite behind the shape of a Durable Object's `storage.sql`. */
function sqlOn(db) {
  return {
    databaseSize: 0,
    exec(query, ...values) {
      if (values.length === 0 && query.includes(";")) { db.exec(query); return { toArray: () => [] }; }
      const rows = db.prepare(query).all(...values.map((v) => (v instanceof ArrayBuffer ? new Uint8Array(v) : v)));
      return { toArray: () => rows.map((row) => Object.fromEntries(Object.entries(row).map(([k, v]) => [k, v instanceof Uint8Array ? v.slice().buffer : v]))) };
    },
  };
}

function fakeEnv() {
  const kv = new Map(Object.entries(TOKENS).map(([token, sid]) => [`session:${token.repeat(16)}`, sid]));
  const db = new DatabaseSync(":memory:");
  const sql = sqlOn(db);
  const links = new L.RunLinkStore(sql);
  const clock = { now: Date.parse("2026-12-29T12:00:00Z") };
  // What RunLinksDO does: adds the time, one call after another.
  const stub = {
    make: async (link) => links.make(link, clock.now),
    list: async (owner) => links.list(owner),
    read: async (id) => links.read(id, clock.now),
    picture: async (id) => links.picture(id, clock.now),
    stop: async (id, owner) => links.stop(id, owner),
    forget: async (owner) => links.forget(owner),
    block: async (id) => links.block(id, clock.now),
    unblock: async (id) => links.unblock(id),
    blocked: async () => links.blocked(),
  };
  return {
    db, clock, kv, sql,
    count: () => db.prepare("SELECT COUNT(*) AS n FROM links").get().n,
    ADMIN_TOKEN: OPERATOR,
    RUN_LINKS: { idFromName: (name) => name, get: () => stub },
    LOBBIES: {
      get: async (key) => kv.get(key) ?? null,
      getWithMetadata: async (key) => ({ value: kv.get(key) ?? null, metadata: null }),
      put: async (key, value) => { kv.set(key, value); },
      delete: async (key) => { kv.delete(key); },
    },
  };
}

/** The smallest file with a JPEG's frame header saying width × height. */
function jpeg(width = 1200, height = 630, padding = 0) {
  const app0 = [0xff, 0xe0, 0, 4, 1, 2];
  const sof = [0xff, 0xc0, 0, 11, 8, height >> 8, height & 255, width >> 8, width & 255, 1, 1, 0x11, 0];
  return new Uint8Array([0xff, 0xd8, ...app0, ...sof, ...new Array(padding).fill(0)]);
}

const RUN = { id: "sts2-1790000000", character: "ironclad", ascension: 9, floorReached: 48, won: true, playTimeSeconds: 1831, endedAt: "2026-12-20T10:00:00.000Z", relics: ["vajra"], deckAtEnd: ["bash+1"], seed: "ABC", steamID: ANA, sourceFile: "/Users/ana/saves/1.run" };
const LOG = '{"v":1,"d":[["bash+1",0,5]],"l":[["strike_ironclad",0,4,"r"]],"f":[{"h":[60,80],"g":99}]}';

function request(method, path, { token, run, log, picture, headers = {} } = {}) {
  let body;
  if (run !== undefined) {
    body = new FormData();
    body.set("run", typeof run === "string" ? run : JSON.stringify(run));
    if (log !== undefined) body.set("log", log);
    if (picture) body.set("picture", new Blob([picture], { type: "image/jpeg" }), "run.jpg");
  }
  return new Request(`https://worker.test${path}`, { method, body, headers: { ...(token ? { authorization: `Bearer ${token.repeat(16)}` } : {}), ...headers } });
}
const call = (env, method, path, opts) => L.handleRunLinkRoute(request(method, path, opts), env, path);
async function share(env, opts = {}) {
  const res = await call(env, "POST", "/run-links", { token: "ana", run: RUN, log: LOG, picture: jpeg(), ...opts });
  return { status: res.status, body: await res.json().catch(() => null) };
}

/** A day on which everyone together has made as many new links as a day takes. */
function fillDay(env) {
  const insert = env.db.prepare("INSERT INTO links (id, owner, run_id, created_at, run) VALUES (?, ?, 'r', ?, '{}')");
  for (let i = 0; i < L.MAX_PER_DAY_EVERYONE; i++) insert.run(`day${i}`, `p${i}`, env.clock.now);
}

await check("a shared run opens for someone who is not signed in", async () => {
  const env = fakeEnv();
  const made = await share(env);
  assert.equal(made.status, 201);
  assert.match(made.body.id, L.LINK_ID_PATTERN);
  const res = await call(env, "GET", `/run-links/${made.body.id}`);
  assert.equal(res.status, 200);
  const link = await res.json();
  assert.deepEqual([link.run.character, link.run.floorReached, link.run.deckAtEnd, link.log, link.hasPicture], ["ironclad", 48, ["bash+1"], LOG, true]);
});

await check("no answer carries the owner's Steam ID or a file path", async () => {
  const env = fakeEnv();
  const { body } = await share(env);
  const text = await (await call(env, "GET", `/run-links/${body.id}`)).text();
  assert.ok(!text.includes(ANA) && !text.includes("owner") && !text.includes("/Users/"), text);
  assert.ok(!JSON.stringify(body).includes(ANA));
});

await check("making a link needs a sign-in, and so does listing them", async () => {
  const env = fakeEnv();
  assert.equal((await call(env, "POST", "/run-links", { run: RUN })).status, 401);
  assert.equal((await call(env, "GET", "/run-links")).status, 401);
  assert.equal(env.count(), 0);
});

await check("sharing the same run again keeps the same link", async () => {
  const env = fakeEnv();
  const first = await share(env);
  const again = await share(env, { log: undefined, picture: undefined });
  assert.deepEqual([again.status, again.body.id, again.body.isNew, again.body.hasPicture], [200, first.body.id, false, true]);
  assert.equal((await (await call(env, "GET", `/run-links/${first.body.id}`)).json()).log, LOG, "a thinner share keeps the history");
  assert.deepEqual((await (await call(env, "GET", "/run-links", { token: "ana" })).json()).links, { [RUN.id]: first.body.id });
});

await check("two players sharing a run with the same id get two links", async () => {
  const env = fakeEnv();
  assert.notEqual((await share(env)).body.id, (await share(env, { token: "bo" })).body.id);
});

await check("only the owner can stop a link, and then it is gone", async () => {
  const env = fakeEnv();
  const { id } = (await share(env)).body;
  assert.equal((await call(env, "DELETE", `/run-links/${id}`)).status, 401);
  assert.equal((await call(env, "DELETE", `/run-links/${id}`, { token: "bo" })).status, 403);
  assert.equal((await call(env, "GET", `/run-links/${id}`)).status, 200);
  assert.equal((await call(env, "DELETE", `/run-links/${id}`, { token: "ana" })).status, 200);
  assert.equal((await call(env, "GET", `/run-links/${id}`)).status, 404);
  assert.equal((await call(env, "GET", `/run-links/${id}/picture`)).status, 404);
  assert.equal(env.count(), 0);
});

await check("deleting the account ends every link", async () => {
  const env = fakeEnv();
  await share(env);
  await share(env, { run: { ...RUN, id: "sts2-2" } });
  const bo = (await share(env, { token: "bo" })).body.id;
  await L.deleteAllRunLinks(env, ANA);
  assert.deepEqual(env.db.prepare("SELECT id, owner FROM links").all().map((row) => [row.id, row.owner]), [[bo, BO]]);
  assert.equal(env.db.prepare("SELECT COUNT(*) AS n FROM copies WHERE owner = ?").get(ANA).n, 0, "nothing keeps the Steam ID");
});

await check("the picture comes back as a JPEG no browser will run, and expires", async () => {
  const env = fakeEnv();
  const { id } = (await share(env)).body;
  const res = await call(env, "GET", `/run-links/${id}/picture`);
  assert.equal(res.headers.get("content-type"), "image/jpeg");
  assert.equal(res.headers.get("x-content-type-options"), "nosniff");
  assert.deepEqual(new Uint8Array(await res.arrayBuffer()).slice(0, 3), new Uint8Array([0xff, 0xd8, 0xff]));
  env.clock.now += L.PICTURE_LIFE + 1;
  assert.equal((await L.readRunLink(env, id)).hasPicture, false);
  assert.equal((await call(env, "GET", `/run-links/${id}/picture`)).status, 404);
  await share(env, { run: { ...RUN, id: "sts2-9" }, picture: undefined });
  assert.equal(env.db.prepare("SELECT picture FROM links WHERE id = ?").get(id).picture, null, "its space is freed");
});

await check("anything but a 1200×630 JPEG is refused, and nothing is stored", async () => {
  const env = fakeEnv();
  const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, ...new Array(40).fill(0)]);
  for (const picture of [jpeg(1200, 631), jpeg(100, 100), png, new TextEncoder().encode("<svg onload=alert(1)>"), new Uint8Array([0xff, 0xd8, 0xff])]) {
    assert.equal((await share(env, { picture })).status, 400);
  }
  assert.equal((await share(env, { picture: jpeg(1200, 630, L.MAX_PICTURE_BYTES) })).status, 413);
  assert.equal(env.count(), 0);
});

await check("a request that says it is too big is refused before it is read", async () => {
  const env = fakeEnv();
  const res = await call(env, "POST", "/run-links", { token: "ana", run: RUN, headers: { "content-length": String(L.MAX_BODY_BYTES + 1) } });
  assert.equal(res.status, 413);
});

await check("one that does not say is cut off on the way in", async () => {
  const env = fakeEnv();
  const chunk = new Uint8Array(64_000);
  let sent = 0;
  const body = new ReadableStream({ pull(c) { if (sent > 5_000_000) c.close(); else { sent += chunk.length; c.enqueue(chunk); } } });
  const res = await L.handleRunLinkRoute(new Request("https://worker.test/run-links", { method: "POST", body, duplex: "half", headers: { authorization: `Bearer ${"ana".repeat(16)}`, "content-type": "multipart/form-data; boundary=x" } }), env, "/run-links");
  assert.equal(res.status, 413);
  assert.ok(sent < L.MAX_BODY_BYTES + 200_000, `read ${sent}`);
});

await check("a bad run or a body that is not a form is refused", async () => {
  const env = fakeEnv();
  assert.equal((await share(env, { run: "{" })).status, 400);
  assert.equal((await share(env, { run: { id: "x" } })).status, 400);
  assert.equal((await share(env, { run: "x".repeat(L.MAX_RUN_CHARS + 1) })).status, 400);
  const res = await L.handleRunLinkRoute(new Request("https://worker.test/run-links", { method: "POST", body: "{}", headers: { authorization: `Bearer ${"ana".repeat(16)}`, "content-type": "application/json" } }), env, "/run-links");
  assert.equal(res.status, 415);
});

await check("a link made from the Steam copy keeps the history's line, unless it could carry an address", () => {
  const good = "1|strike_fool/;bash+1//3;fear/4/-1/steady|bash/0/2/t/neutralize|fire_potion,0|hive|h62,80/g112/ninklet,inklet/fbash>poke";
  assert.equal(L.plainRun({ ...RUN, history: good }).history, good);
  for (const history of ["1|visit evil.example/", "1|mymod:card/", "1|it's/", "1|well-known/", "<b>"]) {
    const run = L.plainRun({ ...RUN, history });
    assert.deepEqual([run.history, run.character], [undefined, "ironclad"], history);
  }
});

await check("a history with anything but slugs and numbers is left out, the run is kept", async () => {
  for (const log of ['{"v":1,"d":[["<img src=x>",0]],"l":[],"f":[]}', "{", "[]", '{"__proto__":{"a":1}}', '{"v":[[[[[[1]]]]]]}', "x".repeat(30_000)]) {
    assert.equal(L.sanitizeLog(log), undefined, log.slice(0, 40));
  }
  assert.equal(L.sanitizeLog(LOG), LOG);
  const env = fakeEnv();
  const { status, body } = await share(env, { log: "{" });
  assert.equal(status, 201);
  assert.equal((await (await call(env, "GET", `/run-links/${body.id}`)).json()).log, undefined);
});

await check("runs shared at the same moment each get a link the owner can see and stop", async () => {
  const env = fakeEnv();
  const runs = ["a", "b", "c", "a", "constructor"];
  const made = await Promise.all(runs.map((id) => share(env, { run: { ...RUN, id } })));
  assert.equal(made[0].body.id, made[3].body.id, "one run, one link");
  const { links } = await (await call(env, "GET", "/run-links", { token: "ana" })).json();
  assert.deepEqual(Object.keys(links).sort(), ["a", "b", "c", "constructor"]);
  for (const id of Object.values(links)) assert.equal((await call(env, "DELETE", `/run-links/${id}`, { token: "ana" })).status, 200);
  assert.equal(env.count(), 0);
});

await check("a run shared again after stopping gets a new link", async () => {
  const env = fakeEnv();
  const { id } = (await share(env)).body;
  await call(env, "DELETE", `/run-links/${id}`, { token: "ana" });
  assert.notEqual((await share(env)).body.id, id);
  assert.equal((await call(env, "GET", `/run-links/${id}`)).status, 404);
});

await check("limits: twenty in ten minutes, sixty in a day, so many links in all", async () => {
  const env = fakeEnv();
  const statuses = [];
  const push = async (i) => { const r = await share(env, { run: { ...RUN, id: `r${i}` }, picture: undefined }); statuses.push(r.status); return r; };
  for (let i = 0; i < 21; i++) await push(i);
  assert.deepEqual([statuses.filter((s) => s === 201).length, statuses[20]], [20, 429]);
  for (let i = 21; i < 61; i++) { if (i % 20 === 1) env.clock.now += 11 * 60_000; await push(i); }
  env.clock.now += 11 * 60_000;
  assert.deepEqual((await push(99)).body, { error: "daily_limit", retry_after_sec: 86_400 });
  assert.equal((await share(env, { token: "bo" })).status, 201, "someone else still can");
  env.clock.now += 86_400_000;
  assert.equal((await push(100)).status, 201);
  const insert = env.db.prepare("INSERT INTO links (id, owner, run_id, created_at, run) VALUES (?, ?, ?, 0, '{}')");
  for (let i = env.count(); i <= L.MAX_LINKS_PER_PLAYER; i++) insert.run(`x${i}`, ANA, `x${i}`);
  assert.equal((await push(101)).status, 409);
  fillDay(env);
  assert.equal((await share(env, { token: "bo", run: { ...RUN, id: "z" } })).body.error, "daily_limit");
});

await check("a full store lets the oldest pictures go, never the links", async () => {
  const env = fakeEnv();
  for (let i = 0; i < 8; i++) { env.clock.now += 1000; await share(env, { run: { ...RUN, id: `r${i}` } }); }
  env.sql.databaseSize = L.PICTURES_FULL_AT + 1;
  await share(env, { run: { ...RUN, id: "r8" } });
  const kept = env.db.prepare("SELECT run_id FROM links WHERE picture IS NOT NULL ORDER BY created_at").all().map((r) => r.run_id);
  assert.deepEqual([kept.sort(), env.count()], [["r5", "r6", "r7", "r8"], 9]);
});

await check("sharing writes nothing to the store sign-ins use", async () => {
  const env = fakeEnv();
  const before = env.kv.size;
  await share(env);
  assert.equal(env.kv.size, before);
});

await check("the operator can take any link down, and only with the token", async () => {
  const env = fakeEnv();
  const { id } = (await share(env)).body;
  const as = (token) => L.handleRunLinkRoute(new Request(`https://worker.test/run-links/${id}`, { method: "DELETE", headers: { authorization: `Bearer ${token}` } }), env, `/run-links/${id}`);
  assert.equal((await as("operator-token-for-testz")).status, 401);
  assert.equal((await as(OPERATOR)).status, 200);
  assert.equal(env.count(), 0);
});

const asOperator = (env, method, path, token = OPERATOR) => L.handleRunLinkRoute(new Request(`https://worker.test${path}`, { method, headers: { authorization: `Bearer ${token}` } }), env, path);

await check("blocking a player takes down all their links and refuses new ones", async () => {
  const env = fakeEnv();
  const { id } = (await share(env)).body;
  await share(env, { run: { ...RUN, id: "sts2-2" } });
  const other = (await share(env, { token: "bo" })).body.id;
  const res = await asOperator(env, "POST", `/run-links/${id}/block`);
  assert.deepEqual([res.status, await res.json()], [200, { ok: true, removed: 2 }]);
  assert.equal((await call(env, "GET", `/run-links/${id}`)).status, 404);
  assert.deepEqual([(await share(env)).status, (await share(env)).body], [403, { error: "blocked" }]);
  assert.equal((await call(env, "GET", `/run-links/${other}`)).status, 200, "nobody else's links go");
  assert.equal((await share(env, { token: "bo", run: { ...RUN, id: "sts2-3" } })).status, 201);
  assert.equal(env.count(), 2);
});

await check("a block outlives deleting the account, and can be undone", async () => {
  const env = fakeEnv();
  const { id } = (await share(env)).body;
  await asOperator(env, "POST", `/run-links/${id}/block`);
  await L.deleteAllRunLinks(env, ANA);
  assert.equal((await share(env)).status, 403, "deleting the account does not lift it");
  const listed = await (await asOperator(env, "GET", "/run-links/blocked")).json();
  assert.deepEqual(listed, { blocked: [{ id, since: new Date(env.clock.now).toISOString() }] });
  assert.ok(!JSON.stringify(listed).includes(ANA));
  assert.equal((await asOperator(env, "DELETE", `/run-links/${id}/block`)).status, 200);
  assert.equal((await share(env)).status, 201);
  assert.equal((await asOperator(env, "DELETE", `/run-links/${id}/block`)).status, 404);
});

await check("blocking twice is one block, and a link nobody made blocks nobody", async () => {
  const env = fakeEnv();
  const { id } = (await share(env)).body;
  await asOperator(env, "POST", `/run-links/${id}/block`);
  assert.deepEqual(await (await asOperator(env, "POST", `/run-links/${id}/block`)).json(), { ok: true, removed: 0 });
  assert.equal((await asOperator(env, "POST", "/run-links/AAAAAAAAAAAA/block")).status, 404);
  assert.equal(env.db.prepare("SELECT COUNT(*) AS n FROM blocked").get().n, 1);
});

await check("only the operator's token blocks; anyone else finds no such page", async () => {
  const env = fakeEnv();
  const { id } = (await share(env)).body;
  for (const token of ["operator-token-for-testz", "ana".repeat(16), "bo".repeat(16)]) {
    assert.equal(await asOperator(env, "POST", `/run-links/${id}/block`, token), null);
    assert.equal(await asOperator(env, "DELETE", `/run-links/${id}/block`, token), null);
    assert.equal(await asOperator(env, "GET", "/run-links/blocked", token), null);
  }
  assert.equal((await share(env)).status, 200);
});

await check("only game ids get into a shared run", async () => {
  const talk = "free skins at evil.example";
  const run = { ...RUN, seed: talk, killedBy: talk, neowBonus: talk, relics: ["vajra", talk], deckAtEnd: ["bash+1", talk], modifiers: [talk], party: ["silent", talk], cardChoices: [{ floor: 1, picked: talk, skipped: [talk, "anger"] }], picks: "1:free%20skins|anger" };
  const clean = L.plainRun(run);
  assert.ok(!/free|evil/.test(JSON.stringify(clean)), JSON.stringify(clean));
  assert.deepEqual([clean.relics, clean.deckAtEnd, clean.party, clean.cardChoices[0].skipped], [["vajra"], ["bash+1"], ["silent", ""], ["anger"]]);
  assert.equal(L.plainRun({ ...RUN, character: talk }), null);
  // An upgraded card travels as "bash%2B1": a real id, so the choices stay.
  assert.equal(L.plainRun({ ...RUN, picks: "3:armaments%2B1|bash,anger%2B1" }).picks, "3:armaments%2B1|bash,anger%2B1");
  assert.equal(L.plainRun({ ...RUN, picks: "3:armaments%2B1|free%20skins" }).picks, undefined);
  assert.equal(L.sanitizeLog(JSON.stringify({ v: 1, d: [[talk, 0]], l: [], f: [] })), undefined);
  assert.ok(L.sanitizeLog(JSON.stringify({ v: 1, d: [["bash+1", 0, [4, 9]]], l: [], f: [{ h: [60, 80], w: ["nibbits_weak"] }] })));
  assert.equal(L.plainRun({ ...RUN, seed: "29_04_2026_1P" }).seed, "29_04_2026_1P");
});

await check("the run's own id and dates carry no text either", () => {
  assert.equal(L.plainRun({ ...RUN, id: "free skins at evil.example" }), null);
  assert.equal(L.plainRun({ ...RUN, id: "s1-3a9f48fe-35e3-4a49-b66d-69503226aa23" }).id, "s1-3a9f48fe-35e3-4a49-b66d-69503226aa23");
  const clean = L.plainRun({ ...RUN, startedAt: "evil.example", endedAt: "evil.example" });
  assert.equal(clean.startedAt, undefined);
  assert.ok(Number.isFinite(Date.parse(clean.endedAt)) && !/evil/.test(clean.endedAt));
  assert.equal(L.plainRun({ ...RUN, endedAt: "2026-12-20T10:00:00.000Z" }).endedAt, "2026-12-20T10:00:00.000Z");
});

await check("a link's picture cannot be swapped once people have seen it", async () => {
  const env = fakeEnv();
  const { id } = (await share(env)).body;
  const seen = () => env.db.prepare("SELECT length(picture) AS n FROM links WHERE id = ?").get(id).n;
  const first = seen();
  assert.equal((await share(env, { picture: jpeg(1200, 630, 5_000) })).status, 200);
  assert.equal(seen(), first);
});

await check("sharing a run again uses up nobody else's day", async () => {
  const env = fakeEnv();
  const copies = env.db.prepare("INSERT INTO copies (owner, at) VALUES (?, ?)");
  for (let i = 0; i < L.MAX_PER_DAY_EVERYONE; i++) copies.run(`p${i}`, env.clock.now);
  assert.equal((await share(env)).status, 201, "a thousand repeats are no new links");
  fillDay(env);
  assert.equal((await share(env)).status, 200, "a run that has a link still opens it on a full day");
  assert.equal((await share(env, { run: { ...RUN, id: "sts2-2" } })).body.error, "daily_limit");
});

await check("made-up ids find nothing", async () => {
  const env = fakeEnv();
  await share(env);
  assert.equal((await call(env, "GET", "/run-links/AAAAAAAAAAAA")).status, 404);
  for (const path of ["/run-links/short", "/run-links/pic:ABCDEFGH", "/run-links/ABCDEFGHJKLM/other"]) assert.equal(await call(env, "GET", path), null, path);
});

await check("ids do not repeat and use every character", async () => {
  const ids = new Set();
  for (let i = 0; i < 400; i++) ids.add((await L.createRunLink(fakeEnv(), ANA, { run: RUN, log: null, picture: null })).id);
  assert.equal(ids.size, 400);
  assert.equal(new Set([...ids].join("")).size, 57);
});

if (!process.exitCode) console.log(`verify-run-links: all ${passed} checks passed`);
