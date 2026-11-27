import { test } from "node:test";
import assert from "node:assert/strict";
import { fakeDisk, fakeStore, loadTree } from "./helpers/fake-disk.mjs";
import { liveOnce, sanitizeLiveSave } from "../lib/live.js";
import { parsePageRequest } from "../lib/messages.js";

const ME = "76561190000000001";
const game = () => loadTree(new URL("./fixtures/saves/SlayTheSpire2", import.meta.url).pathname);

/** A live save shaped like the game's, with every field that must not reach the page. */
function liveSave({ start = 1790000000, act = 0, hp = 56 } = {}) {
  return {
    schema_version: 9, start_time: start, run_time: 300, save_time: start + 300, ascension: 3, game_mode: "standard",
    current_act_index: act,
    rng: { seed: "SECRET", rngs: { up_front: 12 } },
    odds: { unknown_map_point_elite_odds_value: 0.2 },
    shared_relic_grab_bag: { relic_id_lists: { rare: ["RELIC.NEXT_ONE"] } },
    visited_map_coords: [{ col: 3, row: 0 }, { col: 0, row: 1 }],
    map_point_history: [[{ map_point_type: "monster", rooms: [{ room_type: "monster" }], player_stats: [{ current_hp: hp, max_hp: 77, current_gold: 30 }] }]],
    acts: [
      { id: "ACT.OVERGROWTH", saved_map: { width: 7, height: 16, points: [], start: { coord: { col: 3, row: 0 } }, boss: { coord: { col: 3, row: 16 } } },
        rooms: { boss_id: "ENCOUNTER.VANTOM_BOSS", ancient_id: "EVENT.NEOW", elite_encounter_ids: ["ENCOUNTER.BYRDONIS_ELITE"], normal_encounter_ids: ["ENCOUNTER.X"], event_ids: ["EVENT.Y"] } },
      { id: "ACT.HIVE", saved_map: { width: 7, height: 16, points: [] }, rooms: { boss_id: "ENCOUNTER.KAISER_CRAB_BOSS", elite_encounter_ids: ["ENCOUNTER.Z"] } },
    ],
    players: [{
      character_id: "CHARACTER.FOOL", current_hp: hp, max_hp: 77, gold: 30, net_id: 1,
      deck: [{ id: "CARD.STRIKE_FOOL", floor_added_to_deck: 1 }], relics: [{ id: "RELIC.SONG_BOW", floor_added_to_deck: 1 }], potions: [],
      rng: { seed: "SECRET" }, odds: { card_rarity_odds_value: 0.1 }, relic_grab_bag: { relic_id_lists: { common: ["RELIC.NEXT"] } }, unlock_state: { number_of_runs: 3 },
    }],
  };
}

function diskWith(files) {
  const tree = game();
  const saves = tree.steam[ME].profile1.saves;
  Object.assign(saves, files);
  return { disk: fakeDisk({ Users: { tester: { Library: { "Application Support": { SlayTheSpire2: tree } } } } }), tree };
}
const deps = (disk) => ({ readUrl: disk.readUrl, store: fakeStore(), os: "mac" });

test("nothing in the save that the game does not show survives the cleaning", () => {
  const clean = sanitizeLiveSave(liveSave());
  const text = JSON.stringify(clean);
  for (const word of ["SECRET", "rngs", "odds", "relic_grab_bag", "NEXT_ONE", "RELIC.NEXT", "elite_encounter_ids", "normal_encounter_ids", "event_ids", "unlock_state", "KAISER_CRAB"]) {
    assert.equal(text.includes(word), false, `${word} must not reach the page`);
  }
  assert.deepEqual(clean.acts[0].rooms, { boss_id: "ENCOUNTER.VANTOM_BOSS", ancient_id: "EVENT.NEOW" }, "the boss and ancient are on the game's own map");
  assert.ok(clean.acts[0].saved_map, "the map of the act you are in stays");
  assert.equal(clean.acts[1].saved_map, undefined, "the next act's map goes");
  assert.equal(clean.players[0].current_hp, 56);
  assert.equal(sanitizeLiveSave(null), null);
  assert.equal(sanitizeLiveSave([1]), null);
});

test("the cleaning does not change the save it was given", () => {
  const raw = liveSave();
  sanitizeLiveSave(raw);
  assert.equal(raw.rng.seed, "SECRET");
});

test("no run in progress: none", async () => {
  const { disk } = diskWith({});
  assert.deepEqual(await liveOnce(deps(disk), { steamId: ME, known: null }), { ok: true, state: "none" });
});

test("a run in progress comes back cleaned, with where and when it was written", async () => {
  const { disk } = diskWith({ "current_run.save": JSON.stringify(liveSave()), "current_run.save.backup": JSON.stringify(liveSave({ hp: 1 })) });
  const res = await liveOnce(deps(disk), { steamId: ME, known: null });
  assert.equal(res.state, "live");
  assert.equal(res.key, "profile1/saves/current_run.save");
  assert.equal(res.save.players[0].current_hp, 56, "never the .backup copy");
  assert.equal(res.save.rng, undefined);
  assert.ok(Number.isSafeInteger(res.mtime) && Number.isSafeInteger(res.size));
});

test("the same version again is not read: same", async () => {
  const { disk } = diskWith({ "current_run.save": JSON.stringify(liveSave()) });
  const first = await liveOnce(deps(disk), { steamId: ME, known: null });
  const before = disk.reads.length;
  const again = await liveOnce(deps(disk), { steamId: ME, known: { key: first.key, size: first.size, mtime: first.mtime } });
  assert.equal(again.state, "same");
  assert.equal(disk.reads.slice(before).some((url) => url.endsWith("current_run.save")), false, "the file itself is not read");
});

test("caught halfway through a write: busy, so the page asks again", async () => {
  const half = JSON.stringify(liveSave()).slice(0, 400);
  const { disk } = diskWith({ "current_run.save": half });
  assert.deepEqual(await liveOnce(deps(disk), { steamId: ME, known: null }), { ok: true, state: "busy" });
});

test("co-op and modded saves count, and the newest one wins", async () => {
  const { disk, tree } = diskWith({ "current_run_mp.save": JSON.stringify(liveSave({ start: 1790000500, hp: 40 })) });
  tree.steam[ME].modded.profile1.saves["current_run.save"] = JSON.stringify(liveSave({ start: 1790000900, hp: 20 }));
  disk.setMtime(`/Users/tester/Library/Application Support/SlayTheSpire2/steam/${ME}/profile1/saves/current_run_mp.save`, 1_795_000_100);
  disk.setMtime(`/Users/tester/Library/Application Support/SlayTheSpire2/steam/${ME}/modded/profile1/saves/current_run.save`, 1_795_000_200);
  const res = await liveOnce(deps(disk), { steamId: ME, known: null });
  assert.equal(res.key, "modded/profile1/saves/current_run.save");
  assert.equal(res.save.players[0].current_hp, 20);
});

test("co-op: every digit of each player's Steam ID survives, and the reply says whose folder it read", async () => {
  const save = liveSave();
  const friend = { ...save.players[0], character_id: "CHARACTER.SILENT", net_id: 0 };
  const text = JSON.stringify({ ...save, players: [{ ...friend }, { ...save.players[0], net_id: 0 }] })
    .replace('"net_id":0', '"net_id":76561198000000002')
    .replace('"net_id":0', `"net_id":${ME}`);
  const { disk } = diskWith({ "current_run_mp.save": text });
  const res = await liveOnce(deps(disk), { steamId: ME, known: null });
  assert.equal(res.state, "live");
  assert.equal(res.steamId, ME);
  assert.deepEqual(res.save.players.map((p) => p.net_id), ["76561198000000002", ME]);
});

test("only the signed-in account's run is read", async () => {
  const { disk } = diskWith({ "current_run.save": JSON.stringify(liveSave()) });
  assert.deepEqual(await liveOnce(deps(disk), { steamId: "76561190000000009", known: null }), { ok: false, reason: "no-account-folder" });
});

test("a page may ask for the live save only in the expected shape", () => {
  assert.deepEqual(parsePageRequest({ type: "live", steamId: ME, known: null }), { type: "live", steamId: ME, known: null });
  assert.deepEqual(parsePageRequest({ type: "live" }), { type: "live", steamId: "", known: null });
  const known = { key: "profile1/saves/current_run.save", size: 10, mtime: 20 };
  assert.deepEqual(parsePageRequest({ type: "live", steamId: ME, known }), { type: "live", steamId: ME, known });
  for (const bad of [
    { type: "live", known: { key: "../../etc/passwd", size: 1, mtime: 1 } },
    { type: "live", known: { key: "profile1/saves/progress.save", size: 1, mtime: 1 } },
    { type: "live", known: { key: "profile1/saves/current_run.save", size: "1", mtime: 1 } },
    { type: "live", known: [] },
    { type: "live", steamId: "nope" },
  ]) assert.equal(parsePageRequest(bad), null, JSON.stringify(bad));
});
