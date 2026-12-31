/**
 * What a shared run says when its link is pasted into Discord, Reddit or X.
 * Pure, so Web/scripts/verify-run-link-page.mjs runs it in Node.
 */

const APP_ORIGIN = "https://app.spirevault.app";
const DEFAULT_IMAGE = `${APP_ORIGIN}/assets/og-crest-v2.png`;
export const RUN_LINK_ID = /^[2-9A-HJ-NP-Za-km-z]{12}$/;

/** Name and edge color per climber, as the app shows them. */
const CLIMBERS = Object.freeze({
  ironclad: ["Ironclad", "#e5533d"],
  silent: ["Silent", "#4cc26a"],
  defect: ["Defect", "#4aa8f0"],
  regent: ["Regent", "#f0a63a"],
  necrobinder: ["Necrobinder", "#a779f2"],
  fool: ["The Fool", "#f07ab0"],
  watcher: ["Watcher", "#b06cf0"],
});
const MODES = Object.freeze({ daily: "in a daily", blitz: "in Blitz", dread: "in Dread", custom: "in a custom run" });

/** Which game a run is from; its id says so (lib/game.js, gameOfRun). @param {any} run */
const gameTitle = (run) => (String(run.id ?? "").startsWith("s1-") ? "Slay the Spire" : "Slay the Spire 2");

/** "knights_elite" -> "Knights Elite" @param {string} slug */
function titleCase(slug) {
  return slug.split("_").filter(Boolean).map((word) => word[0].toUpperCase() + word.slice(1)).join(" ");
}

/** An entry of one of the tables above; what a run says is not trusted to be a name in them. @template T @param {Record<string, T>} table @param {string} key @returns {T | undefined} */
const known = (table, key) => (Object.hasOwn(table, key) ? table[key] : undefined);

/** 1831 -> "30:31" @param {number} seconds */
function clock(seconds) {
  const total = Math.floor(seconds);
  const [h, m, s] = [Math.floor(total / 3600), Math.floor((total % 3600) / 60), total % 60];
  const two = (n) => String(n).padStart(2, "0");
  return h > 0 ? `${h}:${two(m)}:${two(s)}` : `${m}:${two(s)}`;
}

/** @param {any} run */
function where(run) {
  const mode = run.isCustom === true ? MODES.custom : known(MODES, String(run.gameMode ?? "")) ?? "";
  const level = run.gameMode !== "dread" && Number.isFinite(run.ascension) && run.ascension >= 0 ? `at A${Math.floor(run.ascension)}` : "";
  return [level, mode].filter(Boolean).join(" ");
}

/**
 * @param {any} link the run link as the Worker gives it out
 * @param {string} origin where this page is served
 * @returns {{ title: string, description: string, image: string, url: string, color: string }}
 */
export function runEmbed(link, origin = APP_ORIGIN) {
  const run = link?.run ?? {};
  const [name, color] = known(CLIMBERS, String(run.character ?? "").toLowerCase()) ?? ["A climber", "#ffd23f"];
  const floor = Number.isFinite(run.floorReached) && run.floorReached > 0 ? Math.floor(run.floorReached) : 0;
  const end = run.won === true ? `${name} beat the Spire`
    : run.wasAbandoned === true ? `${name} turned back${floor ? ` on floor ${floor}` : ""}`
    : `${name} fell${floor ? ` on floor ${floor}` : ""}`;
  const facts = [
    gameTitle(run),
    run.won !== true && run.wasAbandoned !== true && typeof run.killedBy === "string" && run.killedBy ? `Slain by ${titleCase(run.killedBy)}` : "",
    run.won === true && floor ? `${floor} floors` : "",
    Number.isFinite(run.playTimeSeconds) && run.playTimeSeconds > 0 ? clock(run.playTimeSeconds) : "",
    Array.isArray(run.deckAtEnd) && run.deckAtEnd.length ? `${run.deckAtEnd.length} cards` : "",
    Array.isArray(run.relics) && run.relics.length ? `${run.relics.length} relics` : "",
    typeof run.seed === "string" && run.seed ? `Seed ${run.seed}` : "",
  ].filter(Boolean);
  return {
    title: [end, where(run)].filter(Boolean).join(" "),
    description: `${facts.join(" · ")}. Open it for the path, the deck and every card's floor.`,
    image: link?.hasPicture === true ? `${origin}/api/run-links/${link.id}/picture` : DEFAULT_IMAGE,
    url: `${origin}/r/${link?.id ?? ""}`,
    color,
  };
}
