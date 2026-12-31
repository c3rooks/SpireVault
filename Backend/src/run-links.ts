import type { Env } from "./types";
import { sanitizeRun, type RunSummary } from "./runs";
import type { RunLinksDO } from "./run-links-do";
import type { MakeResult } from "./run-links-store";

/**
 * Links to one run that open for anyone.
 *
 * A run page used to be reachable only by its owner: "Copy link" made
 * `?run=<id>`, which finds the run in the visitor's own library. A run link
 * is a copy of that one run under its own random id, made when the owner asks
 * for a link and public to whoever has it. app.spirevault.app/r/<id> serves
 * the app with that run's link preview (Web/functions/r/[id].js).
 *
 *   POST   /run-links              signed in; make (or refresh) the link to a run
 *   GET    /run-links              signed in; the caller's links, { runId: linkId }
 *   GET    /run-links/:id          public; the run
 *   GET    /run-links/:id/picture  public; its preview picture
 *   DELETE /run-links/:id          the owner; the link stops working. With the
 *                                  ADMIN_TOKEN: any link, to take one down
 *   POST   /run-links/:id/block    ADMIN_TOKEN; whoever made this link can
 *                                  share no more, and all their links go
 *   DELETE /run-links/:id/block    ADMIN_TOKEN; undoes that
 *   GET    /run-links/blocked      ADMIN_TOKEN; the blocks, by link id
 *
 * This file checks what comes in and what goes out; the links themselves are
 * rows in RunLinksDO (run-links-store.ts), apart from the player's Steam copy
 * (`runs:<steamID>`), whose upload already uses most of a request's processor
 * budget. Ids are random, never derived from the player or the run: a hash of
 * the two could be worked back to a Steam ID.
 */

const ID_CHARS = "23456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
const ID_LENGTH = 12;
export const LINK_ID_PATTERN = /^[2-9A-HJ-NP-Za-km-z]{12}$/;

/** A run with its history is about 5 KB; the picture is 100 to 200 KB. */
export const MAX_RUN_CHARS = 60_000;
export const MAX_PICTURE_BYTES = 400_000;
/** Largest request accepted, checked before the body is read. */
export const MAX_BODY_BYTES = MAX_RUN_CHARS * 3 + MAX_PICTURE_BYTES + 4_096;
const PICTURE_WIDTH = 1200;
const PICTURE_HEIGHT = 630;
/** Longest run history accepted, as in Web/lib/run-log.js. */
const MAX_LOG_CHARS = 24_000;
const MAX_LOG_DEPTH = 5;
const LOG_KEY = /^[A-Za-z]$/;

/** A game id: a card, a relic, a foe. Every id in 816 real saves fits. */
const GAME_ID = /^[a-z0-9_+]{1,72}$/i;
/** `picks` percent-escapes whatever is not plain. Of that only "+" is the
 *  game's own ("bash%2B1", an upgraded card); the rest is not a card id. */
const FOREIGN_PICK = /%(?!2B)|\./;
/** What `history` may hold beyond the game's own ids is a mod's: a colon, a dot, a quote, a space. */
const FOREIGN_HISTORY = /[:.' ]|-(?!1\b)/;
/** The app's own id for a run: "sts2-1766224800", "s1-3a9f48fe-35e3-…". */
const RUN_ID = /^[a-z0-9_-]{1,96}$/i;
const ISO_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?Z$/;
/** "4F2K9QX7ZT", or a daily's "29_04_2026_1P". */
const SEED = /^[a-z0-9_]{1,32}$/i;

/** What the public gets: everything but the owner. */
export interface PublicRunLink {
  id: string;
  createdAt: string;
  run: RunSummary;
  log?: string;
  hasPicture: boolean;
}

type Failure = { ok: false; status: number; error: string; retryAfterSec?: number };

function store(env: Env): DurableObjectStub<RunLinksDO> {
  return env.RUN_LINKS.get(env.RUN_LINKS.idFromName("global"));
}

/**
 * The run with every id that is not the game's left out. A shared run is read
 * by strangers and quoted in link previews, so no field may carry a sentence
 * or an address.
 */
export function plainRun(raw: unknown): RunSummary | null {
  const run = sanitizeRun(raw);
  if (!run || !GAME_ID.test(run.character) || !RUN_ID.test(run.id)) return null;
  const time = (value: string | undefined) => (value && ISO_TIME.test(value) && Number.isFinite(Date.parse(value)) ? value : undefined);
  const id = (value: string | undefined) => (value && GAME_ID.test(value) ? value : undefined);
  const ids = (values: string[]) => values.filter((value) => GAME_ID.test(value));
  return {
    ...run,
    startedAt: time(run.startedAt),
    endedAt: time(run.endedAt) ?? new Date().toISOString(),
    seed: run.seed && SEED.test(run.seed) ? run.seed : undefined,
    killedBy: id(run.killedBy),
    neowBonus: id(run.neowBonus),
    gameMode: id(run.gameMode),
    relics: ids(run.relics),
    deckAtEnd: ids(run.deckAtEnd),
    cardChoices: run.cardChoices?.map((choice) => ({ ...choice, picked: id(choice.picked), skipped: ids(choice.skipped ?? []) })),
    picks: run.picks && FOREIGN_PICK.test(run.picks) ? undefined : run.picks,
    history: run.history && FOREIGN_HISTORY.test(run.history) ? undefined : run.history,
    modifiers: run.modifiers && ids(run.modifiers),
    party: run.party?.map((climber) => id(climber) ?? ""),
  };
}

function newLinkId(): string {
  // 57 characters: bytes past the last whole multiple are thrown away so
  // every character is equally likely.
  const limit = 256 - (256 % ID_CHARS.length);
  let id = "";
  while (id.length < ID_LENGTH) {
    for (const byte of crypto.getRandomValues(new Uint8Array(ID_LENGTH * 2))) {
      if (byte < limit && id.length < ID_LENGTH) id += ID_CHARS[byte % ID_CHARS.length];
    }
  }
  return id;
}

/** Plain nested lists and one-letter objects of slugs and whole numbers. */
function isPlainLog(value: unknown, depth = 0): boolean {
  if (typeof value === "number") return Number.isSafeInteger(value);
  if (typeof value === "string") return value === "" || GAME_ID.test(value);
  if (depth >= MAX_LOG_DEPTH || value === null || typeof value !== "object") return false;
  if (Array.isArray(value)) return value.every((item) => isPlainLog(item, depth + 1));
  return Object.entries(value).every(([key, item]) => LOG_KEY.test(key) && isPlainLog(item, depth + 1));
}

/** The run's history, or undefined when it is not one. The page that draws it
 *  reads it field by field and escapes it; this keeps junk out of storage. */
export function sanitizeLog(raw: unknown): string | undefined {
  if (typeof raw !== "string" || raw.length === 0 || raw.length > MAX_LOG_CHARS) return undefined;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return undefined;
    return isPlainLog(parsed) ? JSON.stringify(parsed) : undefined;
  } catch {
    return undefined;
  }
}

/** Width and height from a JPEG's frame header, or null when it is not a JPEG. */
export function jpegSize(bytes: Uint8Array): { width: number; height: number } | null {
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8 || bytes[2] !== 0xff) return null;
  let at = 2;
  while (at + 9 < bytes.length) {
    if (bytes[at] !== 0xff) return null;
    const marker = bytes[at + 1];
    if (marker === 0xff) { at += 1; continue; }
    const length = (bytes[at + 2] << 8) | bytes[at + 3];
    const isFrame = marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc;
    if (isFrame) {
      return { height: (bytes[at + 5] << 8) | bytes[at + 6], width: (bytes[at + 7] << 8) | bytes[at + 8] };
    }
    if (length < 2 || marker === 0xda || marker === 0xd9) return null;
    at += 2 + length;
  }
  return null;
}

function isPreviewPicture(buffer: ArrayBuffer): boolean {
  if (buffer.byteLength === 0 || buffer.byteLength > MAX_PICTURE_BYTES) return false;
  const size = jpegSize(new Uint8Array(buffer));
  return size?.width === PICTURE_WIDTH && size.height === PICTURE_HEIGHT;
}

/** The body, cut off with an error once it is longer than `max`: not every request says its length. */
function upTo(body: ReadableStream<Uint8Array>, max: number): ReadableStream<Uint8Array> {
  let read = 0;
  return body.pipeThrough(new TransformStream<Uint8Array, Uint8Array>({
    transform(chunk, controller) {
      read += chunk.byteLength;
      if (read > max) controller.error(new RangeError("too_large"));
      else controller.enqueue(chunk);
    },
  }));
}

/** Reads the form a browser sends: `run` (JSON), `log` (text), `picture` (a JPEG, optional). */
export async function readRunLinkForm(
  req: Request,
): Promise<{ ok: true; run: unknown; log: unknown; picture: ArrayBuffer | null } | Failure> {
  const length = Number(req.headers.get("content-length"));
  if (Number.isFinite(length) && length > MAX_BODY_BYTES) return { ok: false, status: 413, error: "too_large" };
  const type = req.headers.get("content-type") ?? "";
  if (!type.toLowerCase().startsWith("multipart/form-data") || !req.body) {
    return { ok: false, status: 415, error: "expected_form_data" };
  }
  try {
    const form = await new Response(upTo(req.body, MAX_BODY_BYTES), { headers: { "content-type": type } }).formData();
    const runText = form.get("run");
    if (typeof runText !== "string" || runText.length > MAX_RUN_CHARS) return { ok: false, status: 400, error: "bad_run" };
    const picture = form.get("picture") as unknown;
    const file = picture && typeof picture === "object" && "arrayBuffer" in picture ? (picture as Blob) : null;
    if (file && file.size > MAX_PICTURE_BYTES) return { ok: false, status: 413, error: "picture_too_large" };
    return { ok: true, run: JSON.parse(runText), log: form.get("log"), picture: file ? await file.arrayBuffer() : null };
  } catch (err) {
    if (err instanceof RangeError) return { ok: false, status: 413, error: "too_large" };
    return { ok: false, status: 400, error: "bad_form" };
  }
}

const REFUSED: Record<Extract<MakeResult, { ok: false }>["error"], number> = { blocked: 403, too_many_links: 409, rate_limited: 429, daily_limit: 429 };

/**
 * Make the link to a run, or refresh the one it has. The same run from the
 * same player always answers with the same link until they stop sharing it.
 */
export async function createRunLink(
  env: Env,
  steamID: string,
  body: { run: unknown; log: unknown; picture: ArrayBuffer | null },
): Promise<{ ok: true; id: string; isNew: boolean; hasPicture: boolean } | Failure> {
  const run = plainRun(body.run);
  if (!run) return { ok: false, status: 400, error: "bad_run" };
  if (body.picture && !isPreviewPicture(body.picture)) return { ok: false, status: 400, error: "bad_picture" };
  const made = await store(env).make({
    newId: newLinkId(),
    owner: steamID,
    runId: run.id,
    run: JSON.stringify(run),
    log: sanitizeLog(body.log) ?? null,
    picture: body.picture,
  });
  return made.ok ? made : { ...made, status: REFUSED[made.error] };
}

/** The caller's own links, so the app can say a run is shared and stop it. */
export async function listRunLinks(env: Env, steamID: string): Promise<Record<string, string>> {
  return Object.fromEntries(await store(env).list(steamID));
}

/** One shared run, as anyone may read it. */
export async function readRunLink(env: Env, id: string): Promise<PublicRunLink | null> {
  const link = LINK_ID_PATTERN.test(id) ? await store(env).read(id) : null;
  if (!link) return null;
  return {
    id: link.id,
    createdAt: new Date(link.createdAt).toISOString(),
    run: JSON.parse(link.run) as RunSummary,
    ...(link.log ? { log: link.log } : {}),
    hasPicture: link.hasPicture,
  };
}

export async function readRunLinkPicture(env: Env, id: string): Promise<ArrayBuffer | null> {
  return LINK_ID_PATTERN.test(id) ? store(env).picture(id) : null;
}

/** Stops a link. @param steamID its owner, or null for the operator taking it down */
export async function stopRunLink(env: Env, steamID: string | null, id: string): Promise<"stopped" | "missing" | "not_yours"> {
  return LINK_ID_PATTERN.test(id) ? store(env).stop(id, steamID) : "missing";
}

/** Blocks whoever made a link from sharing. @returns how many links went, or null when nobody made it */
export async function blockSharer(env: Env, id: string): Promise<number | null> {
  return LINK_ID_PATTERN.test(id) ? store(env).block(id) : null;
}

export async function unblockSharer(env: Env, id: string): Promise<boolean> {
  return LINK_ID_PATTERN.test(id) ? store(env).unblock(id) : false;
}

/** The blocks by the link each was made with. Never says who. */
export async function listBlocked(env: Env): Promise<{ id: string; since: string }[]> {
  return (await store(env).blocked()).map(({ id, at }) => ({ id, since: new Date(at).toISOString() }));
}

/** Every link a player made, for DELETE /account. */
export async function deleteAllRunLinks(env: Env, steamID: string): Promise<void> {
  if (env.RUN_LINKS) await store(env).forget(steamID);
}
