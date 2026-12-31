#!/usr/bin/env node
/**
 * Makes a "Slay the Spire" folder of sample climbs for pictures of the first
 * game's side of the app (scripts/snap-app-for-site.mjs --game 1). Every climb
 * is dealt from the lists below with a fixed seed: nobody's record, and the
 * same folder each time.
 *
 *   node scripts/sts1-sample-climbs.mjs <folder>     # writes <folder>/SlayTheSpire/runs/<CLIMBER>/<time>.run
 */

import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const SEED = 2019;
const DAY = 86_400;
/** The newest climb: December 27, 2026, 9:40 PM in New York. */
const NEWEST = 1_798_425_600;
const DAYS_BETWEEN = 1.6;
/** How much practice shows: 0 deals the wins evenly over the climbs. */
const LATER_IS_BETTER = 0.3;
const words = (list) => list.trim().split(/\s*,\s*/);

/** @type {Record<string, { runs: number, wins: number, hp: number, relic: string, starters: string[], cards: string[], relics: string[] }>} */
const CLIMBERS = {
  IRONCLAD: { runs: 24, wins: 11, hp: 80, relic: "Burning Blood",
    starters: ["Strike_R", "Strike_R", "Strike_R", "Strike_R", "Defend_R", "Defend_R", "Defend_R", "Defend_R", "Bash"],
    cards: words("Shrug It Off, Pommel Strike, Offering, Inflame, Battle Trance, Flame Barrier, Uppercut, Feel No Pain, Shockwave, True Grit, Immolate, Carnage, Demon Form, Corruption, Dark Embrace, Impervious, Limit Break, Armaments"),
    relics: words("Paper Frog, Champion Belt") },
  THE_SILENT: { runs: 17, wins: 8, hp: 70, relic: "Ring of the Snake",
    starters: ["Strike_G", "Strike_G", "Strike_G", "Strike_G", "Defend_G", "Defend_G", "Defend_G", "Defend_G", "Survivor", "Neutralize"],
    cards: words("Backflip, Blade Dance, Footwork, Deadly Poison, Noxious Fumes, Acrobatics, Adrenaline, Accuracy, Leg Sweep, Catalyst, Dash, PiercingWail, Predator, Bouncing Flask, Malaise, Corpse Explosion, Glass Knife"),
    relics: words("Snake Skull, Ninja Scroll") },
  DEFECT: { runs: 13, wins: 5, hp: 75, relic: "Cracked Core",
    starters: ["Strike_B", "Strike_B", "Strike_B", "Defend_B", "Defend_B", "Defend_B", "Zap", "Dualcast"],
    cards: words("Coolheaded, Glacier, Ball Lightning, Cold Snap, Defragment, Skim, Hologram, Capacitor, Loop, Electrodynamics, Echo Form, Compile Driver, Sunder, Conserve Battery, Self Repair, Chill"),
    relics: words("DataDisk, Symbiotic Virus") },
  WATCHER: { runs: 18, wins: 11, hp: 72, relic: "PureWater",
    starters: ["Strike_P", "Strike_P", "Strike_P", "Strike_P", "Defend_P", "Defend_P", "Defend_P", "Defend_P", "Eruption", "Vigilance"],
    cards: words("Tantrum, Adaptation, EmptyFist, InnerPeace, MentalFortress, TalkToTheHand, FearNoEvil, Ragnarok, EmptyBody, Wallop, ThirdEye, Protect, Scrawl, CutThroughFate, Crescendo, Vault, WheelKick"),
    relics: words("Damaru, Yang") },
};
const RELICS = words("Vajra, Anchor, Lantern, Bag of Marbles, Bag of Preparation, Pen Nib, Orichalcum, Happy Flower, Blood Vial, Oddly Smooth Stone, Kunai, Shuriken, Ornamental Fan, HornCleat, Mercury Hourglass, Meat on the Bone, Gremlin Horn, Ice Cream, Dead Branch, Torii, TungstenRod, Du-Vu Doll");
const BOSS_RELICS = words("Runic Pyramid, Snecko Eye, Cursed Key, Sozu, Philosopher's Stone, Fusion Hammer, Coffee Dripper");
/** What waits in each act: its fights, its elites, its bosses. */
const ACTS = [
  { fights: words("Cultist, Jaw Worm, 2 Louse, Small Slimes, Blue Slaver, Gremlin Gang, Looter, Large Slime, 2 Fungi Beasts"), elites: words("Gremlin Nob, Lagavulin, 3 Sentries"), bosses: words("The Guardian, Hexaghost, Slime Boss"), hurt: 9 },
  { fights: words("Spheric Guardian, Chosen, Shell Parasite, 3 Byrds, 2 Thieves, Snake Plant, Snecko, Centurion and Healer"), elites: words("Book of Stabbing, Gremlin Leader, Slavers"), bosses: words("Automaton, Collector, Champ"), hurt: 13 },
  { fights: words("3 Darklings, Orb Walker, Spire Growth, Transient, Maw, 3 Shapes, Writhing Mass"), elites: words("Giant Head, Nemesis, Reptomancer"), bosses: words("Awakened One, Time Eater, Donu and Deca"), hurt: 15 },
];
/** Ways through an act, floor by floor: its chest on the 9th floor, a rest on the 15th, its boss on the 16th. */
const ROUTES = ["MM?$MERMT?EM?MRB", "M?MMRE$MTRM?EMRB", "MMM?ER?MTM$ERMRB"];

/** A small seeded dice roll (mulberry32). @param {number} seed @returns {() => number} */
function dice(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), state | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  };
}

/** Which of a climber's climbs are won: spread out, and more of them late. @param {number} runs @param {number} wins @param {() => number} roll */
function winningClimbs(runs, wins, roll) {
  const order = Array.from({ length: runs }, (_, i) => ({ i, weight: roll() + (LATER_IS_BETTER * i) / runs })).sort((a, b) => b.weight - a.weight);
  return new Set(order.slice(0, wins).map(({ i }) => i));
}

/** The floors climbed. @param {number} last the floor it ended on @param {() => number} roll */
function climb(last, hp, roll) {
  const rooms = [], taken = [], health = [], gold = [], fights = [], choices = [];
  const start = Math.floor(roll() * ROUTES.length);
  let now = hp, purse = 99;
  for (let floor = 1; floor <= last; floor += 1) {
    const act = Math.min(2, Math.floor((floor - 1) / 17)), step = (floor - 1) % 17;
    const { fights: common, elites, bosses, hurt } = ACTS[act];
    const room = step === 16 ? null : ROUTES[(start + act) % ROUTES.length][step];
    const pool = room === "B" ? bosses : room === "E" ? elites : room === "M" ? common : null;
    if (pool) {
      const damage = Math.min(now - 1, Math.round(hurt * (0.3 + roll()) * (room === "M" ? 1 : 1.5)));
      now -= damage;
      purse += 12 + Math.floor(roll() * 14);
      fights.push({ floor, damage, enemies: pool[Math.floor(roll() * pool.length)], turns: 2 + Math.floor(roll() * 5) });
      choices.push(floor);
    }
    if (room === "R" || room === null) now = Math.min(hp, now + Math.round(hp * 0.3));
    if (room === "$") purse = Math.round(purse * 0.3);
    rooms.push(room);
    taken.push(room === "B" ? "BOSS" : room);
    health.push(now);
    gold.push(purse);
  }
  return { rooms, taken, health, gold, fights, choices };
}

/** @param {string} who @param {number} index @param {boolean} isWon @param {number} timestamp @param {() => number} roll */
function sampleRun(who, index, isWon, timestamp, roll) {
  const climber = CLIMBERS[who];
  const pick = (/** @type {string[]} */ list, bias = 1) => list[Math.floor(roll() ** bias * list.length)];
  const last = isWon ? 51 : [16, 16, 24, 28, 33, 33, 41, 50][Math.floor(roll() * 8)];
  const { rooms, taken, health, gold, fights, choices } = climb(last, climber.hp, roll);
  const cards = choices.filter(() => roll() < 0.78).map((floor) => ({ floor, picked: `${pick(climber.cards, 1.5)}${roll() < 0.3 ? "+1" : ""}`, not_picked: [pick(climber.cards), pick(climber.cards)] }));
  const found = rooms.flatMap((room, i) => (room === "E" || room === "T" ? [i + 1] : []));
  const held = new Set([climber.relic]);
  const relics = found.map((floor) => {
    const free = [...climber.relics, ...RELICS].filter((relic) => !held.has(relic));
    const key = free[Math.floor(roll() ** 1.4 * free.length)];
    held.add(key);
    return { floor, key };
  });
  if (last > 17) held.add(pick(BOSS_RELICS));
  const ended = fights.at(-1);
  return {
    play_id: `00000000-0000-4000-8000-${String(timestamp).padStart(12, "0")}`,
    character_chosen: who, ascension_level: Math.min(20, Math.floor((index / climber.runs) * (who === "WATCHER" ? 21 : 17))), is_ascension_mode: true,
    seed_played: String(Math.floor(roll() * 1e15)), timestamp, playtime: Math.round(last * (52 + roll() * 26)),
    victory: isWon, floor_reached: last, ...(isWon ? {} : { killed_by: ended.enemies }), score: last * 18 + (isWon ? 420 : 0),
    path_per_floor: rooms, path_taken: taken, current_hp_per_floor: isWon ? health : [...health.slice(0, -1), 0],
    max_hp_per_floor: rooms.map(() => climber.hp), gold_per_floor: gold, gold: gold.at(-1),
    relics: [...held], relics_obtained: relics, master_deck: [...climber.starters, ...cards.map(({ picked }) => picked)],
    card_choices: cards, damage_taken: fights, is_daily: false, is_endless: false, is_trial: false, chose_seed: false,
  };
}

/** @param {string} folder @returns {string} the "SlayTheSpire" folder to pick in the app */
export function writeSampleClimbs(folder) {
  const roll = dice(SEED);
  const turns = Object.entries(CLIMBERS).flatMap(([who, { runs, wins }]) => {
    const won = winningClimbs(runs, wins, roll);
    return Array.from({ length: runs }, (_, index) => ({ who, index, isWon: won.has(index), place: (index + 0.2 + roll() * 0.7) / runs }));
  }).sort((a, b) => a.place - b.place);
  turns.forEach(({ who, index, isWon }, i) => {
    const timestamp = Math.round(NEWEST - (turns.length - 1 - i) * DAYS_BETWEEN * DAY - (i === turns.length - 1 ? 0 : roll() * 6 * 3600));
    const dir = join(folder, "SlayTheSpire", "runs", who);
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, `${timestamp}.run`), JSON.stringify(sampleRun(who, index, isWon, timestamp, roll)));
  });
  return join(folder, "SlayTheSpire");
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const folder = process.argv[2];
  if (!folder) throw new Error("say where: node scripts/sts1-sample-climbs.mjs <folder>");
  process.stdout.write(`${writeSampleClimbs(folder)}\n`);
}
