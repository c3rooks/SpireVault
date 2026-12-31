// stats-engine.js
// =========================================================================
// Direct JS port of TheVault/Sources/VaultCore/Stats/StatsEngine.swift.
// Same input shape (a list of RunRecord objects), same bucket math, same
// thresholds, same sort. Output shape mirrors `StatsReport` so the rendering
// layer doesn't have to think about which engine produced it.
//
// Pure functions — zero side effects, no I/O. Safe to run on the main thread
// for histories well into the thousands. (We did some napkin math: 10k runs
// × ~50 cards each × ~5 ascensions averages ≈ a few million ops, all object
// keys, all native — comfortably <100ms even on mid-range phones.)
// =========================================================================

// "fool" = The Fool, the STS2 public-beta character (v0.113.0).
const VALID_CHARACTERS = new Set(["ironclad", "silent", "regent", "necrobinder", "defect", "fool"]);

/**
 * "blitz" | "dread" when a run's game mode gives its `ascension` number a
 * meaning other than the standard ladder, else "". Blitz (beta v0.113.0)
 * has its own 5-level Ascension ladder shared across characters; Dread
 * forces every ascension modifier on. The exact save literals are
 * unconfirmed, so anything mentioning either word counts (the parser
 * already folds them to the bare word).
 */
export function offLadderMode(gameMode) {
  if (typeof gameMode !== "string") return "";
  const mode = gameMode.toLowerCase();
  if (mode.includes("blitz")) return "blitz";
  if (mode.includes("dread")) return "dread";
  return "";
}

/**
 * Normalize a single record so downstream math doesn't have to care about the
 * dozen ways a save file might disagree with itself ("Ironclad" vs "ironclad",
 * `won: 1` vs `won: true`, missing keys, etc).
 */
export function normalizeRun(run) {
  if (!run || typeof run !== "object") return null;
  const character = (() => {
    const raw = run.character;
    if (typeof raw !== "string") return null;
    const k = raw.toLowerCase().replace(/\s+/g, "");
    const compact = k.replace(/^character\./, "").replace(/_/g, "");
    if (compact === "fool" || compact === "thefool") return "fool";
    if (k === "ironclad" || k === "ic") return "ironclad";
    if (k === "silent"   || k === "si") return "silent";
    if (k === "regent"   || k === "re" || k === "rg") return "regent";
    if (k === "necrobinder" || k === "nb" || k === "binder") return "necrobinder";
    if (k === "defect"   || k === "df" || k === "de") return "defect";
    // Only in the first game, whose run ids say so (lib/sts1-run-parser.js).
    if (k === "watcher" && String(run.id ?? "").startsWith("s1-")) return "watcher";
    return null;
  })();
  // Rollups (macOS CLI history.json) keep the save's mode under
  // `raw.game_mode`. Only the off-ladder beta modes are carried through:
  // they are what keeps a Blitz/Dread ascension off the standard ladder,
  // and leaving every other mode out keeps main-branch rollups exactly as
  // they rendered before.
  const mode = offLadderMode(run.gameMode ?? run.game_mode ?? run.raw?.game_mode);
  return {
    ...(mode ? { gameMode: mode } : {}),
    id: String(run.id ?? `${run.seed ?? "noseed"}-${run.endedAt ?? run.parsedAt ?? Date.now()}`),
    character,
    ascension: Number.isFinite(run.ascension) ? Math.max(0, Math.min(20, run.ascension | 0)) : null,
    seed: typeof run.seed === "string" ? run.seed : null,
    won: run.won === true || run.won === 1,
    floorReached: Number.isFinite(run.floorReached) ? run.floorReached | 0 : null,
    playTimeSeconds: Number.isFinite(run.playTimeSeconds) ? run.playTimeSeconds | 0 : null,
    startedAt: parseDate(run.startedAt),
    endedAt: parseDate(run.endedAt) ?? parseDate(run.parsedAt),
    relics: Array.isArray(run.relics) ? run.relics.map(String) : [],
    deckAtEnd: Array.isArray(run.deckAtEnd) ? run.deckAtEnd.map(String) : [],
    cardPicks: Array.isArray(run.cardPicks) ? run.cardPicks : [],
  };
}

function parseDate(d) {
  if (!d) return null;
  const t = Date.parse(d);
  return Number.isFinite(t) ? new Date(t) : null;
}

/**
 * Mirror of `StatsEngine.summarize` in Swift.
 */
export function summarize(runs, opts = {}) {
  const relicMinSample = opts.relicMinSample ?? 3;
  const cardMinSample  = opts.cardMinSample  ?? 3;
  const topN           = opts.topN           ?? 15;

  const total = runs.length;
  const wins  = runs.reduce((acc, r) => acc + (r.won === true ? 1 : 0), 0);

  const byCharacter = bucket(
    runs,
    (r) => r.character,
    (r) => r.won === true,
  );

  // The standard Ascension ladder only. Blitz levels and Dread runs are
  // not standard-ladder levels, so they stay out of byAscension (which
  // feeds highest ascension, the per-ascension tables and the spire).
  // They still count in every other bucket and in the overall win rate,
  // the same treatment Daily and Custom runs get. Deliberate divergence
  // from StatsEngine.swift, which has no game-mode field to key off.
  const byAscension = bucket(
    runs.filter((r) => !offLadderMode(r.gameMode)),
    (r) => r.ascension == null ? null : `A${r.ascension}`,
    (r) => r.won === true,
  ).sort((a, b) => parseAsc(a.key) - parseAsc(b.key));

  const byRelic = relicBuckets(runs, relicMinSample, topN);

  const { picked, skipped } = cardPickStats(runs, cardMinSample, topN);

  return {
    totalRuns: total,
    totalWins: wins,
    overallWinrate: total === 0 ? 0 : wins / total,
    byCharacter,
    byAscension,
    byRelic,
    topPickedCards: picked,
    topSkippedCards: skipped,
    generatedAt: new Date().toISOString(),
  };
}

function parseAsc(key) {
  const n = Number((key ?? "").replace(/^A/, ""));
  return Number.isFinite(n) ? n : -1;
}

function bucket(runs, keyFn, wonFn) {
  const counts = new Map();
  for (const r of runs) {
    const k = keyFn(r);
    if (k == null) continue;
    const c = counts.get(k) ?? { runs: 0, wins: 0 };
    c.runs += 1;
    if (wonFn(r)) c.wins += 1;
    counts.set(k, c);
  }
  const out = [];
  for (const [key, c] of counts) {
    out.push({
      key,
      runs: c.runs,
      wins: c.wins,
      winrate: c.runs === 0 ? 0 : c.wins / c.runs,
      pickedRate: null,
    });
  }
  return out.sort((a, b) => (b.runs - a.runs) || (b.wins - a.wins));
}

/**
 * Wilson lower-bound at 95% confidence. Penalizes small samples so a
 * 3-run / 2-win relic (66.7% raw) doesn't out-rank a 30-run / 17-win
 * relic (56.7% raw) just because the small sample lucked out. Used for
 * both ranking and color-tone in the relic and card panels — keeps the
 * "top winrate" lists honest when total runs are low.
 */
function wilsonLowerBound(wins, runs) {
  if (runs <= 0) return 0;
  const z = 1.96;
  const p = wins / runs;
  const denom = 1 + (z * z) / runs;
  const center = p + (z * z) / (2 * runs);
  const margin = z * Math.sqrt((p * (1 - p) + (z * z) / (4 * runs)) / runs);
  return Math.max(0, (center - margin) / denom);
}

function relicBuckets(runs, minSample, topN) {
  const seen = new Map();
  for (const r of runs) {
    const unique = new Set(r.relics ?? []);
    for (const relic of unique) {
      const c = seen.get(relic) ?? { runs: 0, wins: 0 };
      c.runs += 1;
      if (r.won === true) c.wins += 1;
      seen.set(relic, c);
    }
  }
  const total = Math.max(runs.length, 1);
  const out = [];
  for (const [key, c] of seen) {
    if (c.runs < minSample) continue;
    const winrate = c.runs === 0 ? 0 : c.wins / c.runs;
    out.push({
      key,
      runs: c.runs,
      wins: c.wins,
      winrate,
      lb: wilsonLowerBound(c.wins, c.runs),
      pickedRate: c.runs / total,
    });
  }
  return out
    .sort((a, b) => (b.lb - a.lb) || (b.winrate - a.winrate) || (b.runs - a.runs))
    .slice(0, topN);
}

/**
 * Last tie-break for a ranked list: the key, in plain code-point order. Cards
 * that tie on every number otherwise rank by the order the runs happened to
 * be loaded in, which differs between a device that read the save folder and
 * one that loaded the Steam copy: the same history then lists tied cards
 * differently, and past the top-N cut shows different cards. Not
 * localeCompare, which varies with the device's language.
 */
function byKey(a, b) {
  return a.key < b.key ? -1 : a.key > b.key ? 1 : 0;
}

function cardPickStats(runs, minSample, topN) {
  const offered = new Map();
  const picked = new Map();
  const pickedWins = new Map();

  const inc = (m, k) => m.set(k, (m.get(k) ?? 0) + 1);

  for (const r of runs) {
    const won = r.won === true;
    for (const choice of r.cardPicks ?? []) {
      const opts = Array.isArray(choice.offered) ? new Set(choice.offered) : null;
      if (opts) for (const o of opts) inc(offered, String(o));
      if (typeof choice.picked === "string" && choice.picked.length) {
        inc(picked, choice.picked);
        if (won) inc(pickedWins, choice.picked);
      }
    }
  }

  // Most picked: weighted by raw pick count, with derived winrate.
  const mostPicked = [];
  for (const [k, n] of picked) {
    if (n < minSample) continue;
    const w = pickedWins.get(k) ?? 0;
    const off = offered.get(k) ?? n;
    mostPicked.push({
      key: k,
      runs: n,
      wins: w,
      winrate: n === 0 ? 0 : w / n,
      lb: wilsonLowerBound(w, n),
      pickedRate: n / Math.max(off, 1),
    });
  }
  mostPicked.sort((a, b) => b.runs - a.runs || b.winrate - a.winrate || byKey(a, b));

  // Most skipped: offered enough to be meaningful AND picked < 50% of the time.
  const mostSkipped = [];
  for (const [k, off] of offered) {
    if (off < minSample) continue;
    const p = picked.get(k) ?? 0;
    const rate = p / off;
    if (rate >= 0.5) continue;
    mostSkipped.push({
      key: k,
      runs: off,
      wins: p,
      winrate: 0,
      pickedRate: rate,
    });
  }
  mostSkipped.sort((a, b) => (a.pickedRate ?? 0) - (b.pickedRate ?? 0) || b.runs - a.runs || byKey(a, b));

  return {
    picked: mostPicked.slice(0, topN),
    skipped: mostSkipped.slice(0, topN),
  };
}

/**
 * Filter helpers — replicate the macOS app's RunFilter.
 */
export function applyFilter(runs, filter = {}) {
  const { character, won, since } = filter;
  const sinceMs = since ? Date.parse(since) : null;
  return runs.filter((r) => {
    if (character && r.character !== character) return false;
    if (won === true  && r.won !== true)  return false;
    if (won === false && r.won === true)  return false;
    if (sinceMs && r.endedAt && r.endedAt.getTime() < sinceMs) return false;
    return true;
  });
}

/**
 * Pull a clean list of normalized runs out of whatever JSON shape we got.
 *
 * Two valid input shapes:
 *
 *   1. **Rollup `history.json`** — produced by The Vault macOS CLI.
 *      Looks like `{ header, runs: [...] }` or just `{ runs: [...] }` or
 *      a bare array.
 *
 *   2. **Single STS2 `.run` file** — written directly by Slay the Spire 2,
 *      one per game. Shape is the raw save: `{ players: [...],
 *      map_point_history: [...] }`. We dispatch to `parseSTS2Run` so a
 *      single dropped `.run` file produces a one-element rollup.
 *
 * Returns `{ ok, runs, error? }`. `runs` is always normalized into the
 * shape downstream stats math expects, regardless of input shape.
 */
/**
 * @param {unknown} parsed a save file as parsed JSON
 * @param {{ ownerIds?: Iterable<string> }} [context] who the local player is,
 *   for a co-op `.run` file (lib/run-owner.js): hints, most trusted first
 */
export async function extractRuns(parsed, context = {}) {
  // Shape 2: raw STS2 `.run` file. Look for the fingerprint and dispatch
  // to the dedicated parser. Lazy-loaded so the rollup path stays sync.
  if (parsed && typeof parsed === "object" && !Array.isArray(parsed)
      && Array.isArray(parsed.players) && Array.isArray(parsed.map_point_history)) {
    // Version token is load-bearing, not decoration: /lib/* is served
    // `immutable` for a year, so an unversioned URL here would pin whatever
    // parser a user first downloaded. This is the file that has to change the
    // day STS2 ships a new save schema. Bump on every parser edit.
    const { parseSTS2Run } = await import("./sts2-run-parser.js?v=31");
    const r = parseSTS2Run(parsed, "drop.run", context);
    if (!r) return { ok: false, error: "File has STS2 run shape but couldn't be parsed." };
    return { ok: true, runs: [r] };
  }

  // Shape 1: rollup. Find the runs array.
  let arr;
  if (Array.isArray(parsed)) arr = parsed;
  else if (Array.isArray(parsed?.runs)) arr = parsed.runs;
  else if (Array.isArray(parsed?.history)) arr = parsed.history;
  else return { ok: false, error: "Couldn't find a run list in this file." };

  // Runs of the first game keep everything their own save said.
  const isFirstGame = (run) => String(run?.id ?? "").startsWith("s1-");
  const reread = arr.some(isFirstGame) ? (await import("./sts1-run-parser.js?v=24")).rereadSts1Run : normalizeRun;
  const runs = arr.map((run) => (isFirstGame(run) ? reread(run) : normalizeRun(run))).filter(Boolean);
  return { ok: true, runs };
}

export const VALID_CHAR_KEYS = VALID_CHARACTERS;
