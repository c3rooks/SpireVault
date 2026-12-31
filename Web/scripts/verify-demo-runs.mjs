#!/usr/bin/env node
/**
 * Offline checks for the sample runs a visitor sees before bringing in a save
 * (lib/demo-runs.js, lib/demo-history.js): each one tells what a real save
 * tells, floor by floor, and its numbers add up.
 *
 * Run: node Web/scripts/verify-demo-runs.mjs   (part of `make preflight`)
 */

import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const WEB = join(dirname(fileURLToPath(import.meta.url)), "..");
const lib = (name) => import(join(WEB, "lib", name));
const { getDemoRuns } = await lib("demo-runs.js");
const { readRunLog } = await lib("run-log.js");
const { cardFacts } = await lib("card-facts.js");
const { foe } = await lib("foes.js");
const { CLIMBERS } = await lib("demo-world.js");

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

const runs = getDemoRuns();
const told = runs.map((run) => ({ run, history: readRunLog(run.log), nodes: run.pathByAct.flatMap((act) => act.nodes) }));
const plain = (id) => id.split("+")[0];
const isFight = (node) => ["combat", "elite", "boss"].includes(node.type);
/** Runs `test` on every floor of every sample run. */
const everyFloor = (test) => told.forEach(({ run, history, nodes }) => history.floors.forEach((floor, i) => test({ run, floor, node: nodes[i], before: history.floors[i - 1], at: `${run.id}, floor ${i + 1}` })));

await check("every sample run keeps a history, one entry for each room it went through", () => {
  assert.equal(runs.length, 73);
  for (const { run, history, nodes } of told) {
    assert.ok(history, `${run.id} has no history`);
    assert.equal(history.floors.length, nodes.length, run.id);
    assert.equal(nodes.length, run.floorReached, run.id);
    assert.equal(history.acts.length, 3, `${run.id}: names of the acts`);
  }
});

await check("a win ends alive, a loss ends at 0 HP on the last floor and nowhere before", () => {
  for (const { run, history } of told) {
    const last = history.floors.at(-1);
    assert.equal(last.hp > 0, run.won, `${run.id}: ${last.hp} HP at the end`);
    assert.ok(history.floors.slice(0, -1).every((floor) => floor.hp > 0), `${run.id} was dead before its last floor`);
  }
});

await check("HP and gold on every floor follow from the floor before", () => {
  everyFloor(({ floor, before, at }) => {
    assert.ok(floor.hp <= floor.maxHp && floor.gold >= 0, at);
    if (!before) return;
    assert.equal(floor.hp, before.hp - floor.damage + floor.healed, `${at}: HP`);
    assert.equal(floor.gold, before.gold + floor.goldGained - floor.goldSpent, `${at}: gold`);
  });
});

await check("every fight names enemies the app has a picture of, and every event has its name", () => {
  everyFloor(({ floor, node, at }) => {
    if (isFight(node)) {
      assert.ok(floor.turns > 0 && floor.enemies.length > 0, `${at}: a fight without a turn or an enemy`);
      assert.deepEqual(floor.enemies.filter((id) => !foe(id)?.src), [], at);
    } else assert.equal(floor.enemies.length, 0, at);
    if (node.type === "event") assert.equal(floor.foes.length, 1, `${at}: an event without its name`);
  });
});

await check("a loss was dealt by what stood on its last floor", () => {
  for (const { run, history, nodes } of told.filter(({ run }) => !run.won)) {
    assert.ok(isFight(nodes.at(-1)), run.id);
    assert.equal(history.floors.at(-1).foes[0].replace(/_(boss|elite|normal|weak)$/, ""), run.killedBy, run.id);
  }
});

await check("every act is laid out as in the game: its Ancient first, no elite in the first five rooms, a treasure room ninth, a campfire before the boss", () => {
  for (const { run } of told) {
    run.pathByAct.forEach(({ nodes }, i) => {
      const at = `${run.id}, act ${i + 1}`;
      assert.ok(nodes[0].type === "event" && nodes[0].room !== "event", `${at} opens on ${nodes[0].room}`);
      assert.ok(nodes.slice(0, 5).every((node) => node.type !== "elite"), `${at}: an elite too early`);
      if (nodes.length > 8) assert.equal(nodes[8].type, "chest", at);
      if (nodes.length > 15) assert.equal(nodes[15].type, "rest", at);
      if (nodes.length > 16) assert.equal(nodes[16].type, "boss", at);
    });
  }
});

await check("a shop gives nothing for free, and nobody pays for nothing", () => {
  const cheapest = { card: 48, relic: 150, removal: 75 };
  everyFloor(({ floor, node, at }) => {
    if (node.type !== "shop") return assert.equal(floor.goldSpent, 0, `${at}: paid outside a shop`);
    const least = floor.gained.length * cheapest.card + floor.relics.length * cheapest.relic + floor.removed.length * cheapest.removal;
    assert.ok(floor.goldSpent >= least, `${at}: ${floor.goldSpent} gold for what costs ${least}`);
    assert.equal(floor.goldSpent > 0, least > 0, `${at}: ${floor.goldSpent} gold for nothing`);
  });
});

await check("the deck is the starting deck plus the cards its floors gave, spelled as a save spells them", () => {
  for (const { run, history } of told) {
    const later = history.deck.filter((card) => !card.isStarter);
    const gained = history.floors.flatMap((floor, i) => floor.gained.map((id) => `${id}@${i + 1}`));
    assert.deepEqual(later.map((card) => `${card.id}@${card.floor}`).sort(), gained.sort(), run.id);
    assert.deepEqual(run.deckAtEnd, history.deck.map((card) => card.id + (card.level ? `+${card.level}` : "")), run.id);
    assert.deepEqual(run.deckAtEnd.map(plain).filter((id) => !cardFacts(2, id, false)), [], `${run.id}: cards the game does not have`);
    assert.deepEqual(run.cardPicks.map((pick) => `${pick.picked}@${pick.floor}`).sort(), gained.sort(), `${run.id}: card choices`);
  }
});

await check("a card leaves the deck at a shop, and is gone from it at the end", () => {
  assert.ok(told.some(({ history }) => history.lost.length > 0));
  for (const { run, history, nodes } of told) {
    assert.deepEqual(history.lost.map((card) => `${card.id}@${card.lostOn}`), history.floors.flatMap((floor, i) => floor.removed.map((id) => `${id}@${i + 1}`)), run.id);
    assert.ok(history.lost.every((card) => nodes[card.lostOn - 1].type === "shop"), run.id);
    assert.equal(history.deck.filter((card) => card.isStarter).length + history.lost.length, CLIMBERS[run.character].deck.length, run.id);
  }
});

await check("the samples look like runs people play: hurt, not always nearly dead, and gold gets spent", () => {
  const middle = (list) => [...list].sort((a, b) => a - b)[Math.floor(list.length / 2)];
  const floors = told.flatMap(({ history }) => history.floors.slice(0, -1));
  assert.ok(floors.filter((floor) => floor.hp < 10).length / floors.length < 0.08, "too many floors under 10 HP");
  const gold = middle(told.filter(({ run }) => run.won).map(({ history }) => history.floors.at(-1).gold));
  assert.ok(gold < 400, `half of the wins end on more than ${gold} gold`);
});

await check("a card is upgraded at a campfire, after it was picked up", () => {
  for (const { run, history } of told) {
    const upgraded = [...history.deck, ...history.lost.map((card) => ({ ...card, upgradedOn: [] }))].flatMap((card) => card.upgradedOn.map((on) => ({ card, on })));
    for (const { card, on } of upgraded) {
      assert.ok(on > (card.floor ?? 0), `${run.id}: ${card.id}`);
      assert.deepEqual(history.floors[on - 1].rest, ["smith"], `${run.id}, floor ${on}`);
    }
    assert.equal(upgraded.length, history.floors.filter((floor) => floor.rest.includes("smith")).length, run.id);
  }
});

await check("every relic but the climber's own was picked up on a floor", () => {
  for (const { run, history } of told) {
    const found = history.floors.flatMap((floor) => floor.relics);
    assert.deepEqual([...run.relics.slice(1)].sort(), [...found].sort(), run.id);
    assert.equal(new Set(run.relics).size, run.relics.length, `${run.id}: the same relic twice`);
  }
});

await check("the belt holds the potions that were found and not used", () => {
  for (const { run, history } of told) {
    const count = (key) => history.floors.flatMap((floor) => floor[key]);
    assert.equal(history.belt.filter(Boolean).length, count("potions").length - count("potionsUsed").length, run.id);
    assert.deepEqual([...new Set(count("potions"))].filter((id) => !existsSync(join(WEB, `assets/sts2/potions/${id.replace(/_/g, "")}.webp`))), [], run.id);
  }
});

await check("the samples are the same on every visit", async () => {
  const again = (await import(`${join(WEB, "lib", "demo-runs.js")}?again`)).getDemoRuns();
  assert.deepEqual(again.map((run) => run.log), runs.map((run) => run.log));
});

if (!process.exitCode) console.log(`verify-demo-runs: all ${passed} checks passed`);
