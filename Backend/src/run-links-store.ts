/**
 * The table of shared runs, inside RunLinksDO (run-links-do.ts). Plain SQL
 * over whatever runs it, so scripts/verify-run-links.mjs uses the same code
 * on Node's own SQLite.
 *
 * Every call runs start to finish before the next one, so a player who
 * shares two runs at once gets two links, and no link can exist that its
 * owner cannot see and stop.
 */

export interface Sql {
  exec(query: string, ...values: (string | number | null | ArrayBuffer)[]): { toArray(): Record<string, unknown>[] };
  /** Bytes in use. */
  readonly databaseSize: number;
}

/** One shared run as it is stored. `owner` never leaves the Worker. */
export interface StoredLink {
  id: string;
  createdAt: number;
  run: string;
  log: string | null;
  hasPicture: boolean;
}

export interface NewLink {
  /** Used when this run has no link yet. */
  newId: string;
  owner: string;
  runId: string;
  run: string;
  log: string | null;
  picture: ArrayBuffer | null;
}

export type MakeResult =
  | { ok: true; id: string; isNew: boolean; hasPicture: boolean }
  | { ok: false; error: "too_many_links" | "blocked" }
  | { ok: false; error: "rate_limited" | "daily_limit"; retryAfterSec: number };

const MINUTE = 60_000;
const DAY = 86_400_000;
/** Live links one player can have. */
export const MAX_LINKS_PER_PLAYER = 200;
/** Copies one player can ask for: in ten minutes, and in a day. */
export const MAX_PER_WINDOW = 20;
export const MAX_PER_DAY = 60;
const WINDOW = 10 * MINUTE;
/** New links from everyone together in a day, so no crowd of accounts can fill
 *  the storage. Sharing a run again stores nothing new and is not counted. */
export const MAX_PER_DAY_EVERYONE = 1_000;
/** Pictures are kept half a year from the last time the run was shared:
 *  chat apps keep their own copy, and storage is shared by every player.
 *  Without one the preview falls back to the app's own picture. */
export const PICTURE_LIFE = 180 * DAY;
/** The account's free storage is 5 GB, and the co-op queue lives in it too.
 *  Past this, each new picture pushes out the oldest ones. */
export const PICTURES_FULL_AT = 3_000_000_000;
const OLDEST_PICTURES_DROPPED = 5;

const SCHEMA = `
  CREATE TABLE IF NOT EXISTS links (
    id TEXT PRIMARY KEY, owner TEXT NOT NULL, run_id TEXT NOT NULL, created_at INTEGER NOT NULL,
    run TEXT NOT NULL, log TEXT, picture BLOB, picture_until INTEGER, UNIQUE (owner, run_id));
  CREATE INDEX IF NOT EXISTS links_by_time ON links (created_at);
  CREATE INDEX IF NOT EXISTS links_by_picture_end ON links (picture_until);
  CREATE TABLE IF NOT EXISTS copies (owner TEXT NOT NULL, at INTEGER NOT NULL);
  CREATE INDEX IF NOT EXISTS copies_by_owner ON copies (owner, at);
  CREATE INDEX IF NOT EXISTS copies_by_time ON copies (at);
  CREATE TABLE IF NOT EXISTS blocked (owner TEXT PRIMARY KEY, link_id TEXT NOT NULL UNIQUE, at INTEGER NOT NULL);`;

export class RunLinkStore {
  constructor(private readonly sql: Sql) {
    sql.exec(SCHEMA);
  }

  private count(query: string, ...values: (string | number)[]): number {
    return Number(this.sql.exec(query, ...values).toArray()[0]?.n ?? 0);
  }

  private limitHit(owner: string, isNew: boolean, now: number): MakeResult | null {
    const since = (at: number) => this.count("SELECT COUNT(*) AS n FROM copies WHERE owner = ? AND at > ?", owner, at);
    if (since(now - WINDOW) >= MAX_PER_WINDOW) return { ok: false, error: "rate_limited", retryAfterSec: WINDOW / 1000 };
    const newToday = isNew ? this.count("SELECT COUNT(*) AS n FROM links WHERE created_at > ?", now - DAY) : 0;
    if (since(now - DAY) >= MAX_PER_DAY || newToday >= MAX_PER_DAY_EVERYONE) {
      return { ok: false, error: "daily_limit", retryAfterSec: DAY / 1000 };
    }
    return null;
  }

  /**
   * The link to a run: a new one, or the one it has with the run and history
   * brought up to date. Its picture stays the first one: a link that people
   * already passed around must not start showing something else.
   */
  make(link: NewLink, now: number): MakeResult {
    if (this.count("SELECT COUNT(*) AS n FROM blocked WHERE owner = ?", link.owner) > 0) return { ok: false, error: "blocked" };
    this.sql.exec("DELETE FROM copies WHERE at <= ?", now - DAY);
    this.sql.exec("UPDATE links SET picture = NULL, picture_until = NULL WHERE picture_until <= ?", now);
    if (this.sql.databaseSize > PICTURES_FULL_AT) {
      this.sql.exec(
        "UPDATE links SET picture = NULL, picture_until = NULL WHERE id IN (SELECT id FROM links WHERE picture_until IS NOT NULL ORDER BY picture_until LIMIT ?)",
        OLDEST_PICTURES_DROPPED,
      );
    }
    const isNew = this.sql.exec("SELECT id FROM links WHERE owner = ? AND run_id = ?", link.owner, link.runId).toArray().length === 0;
    const limited = this.limitHit(link.owner, isNew, now);
    if (limited) return limited;

    if (isNew && this.count("SELECT COUNT(*) AS n FROM links WHERE owner = ?", link.owner) >= MAX_LINKS_PER_PLAYER) {
      return { ok: false, error: "too_many_links" };
    }
    this.sql.exec("INSERT INTO copies (owner, at) VALUES (?, ?)", link.owner, now);
    // A copy that knows less (a phone without the history) takes nothing away.
    const [row] = this.sql.exec(
      `INSERT INTO links (id, owner, run_id, created_at, run, log, picture, picture_until) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT (owner, run_id) DO UPDATE SET run = excluded.run, log = COALESCE(excluded.log, log),
         picture = COALESCE(picture, excluded.picture), picture_until = COALESCE(excluded.picture_until, picture_until)
       RETURNING id, picture_until`,
      link.newId, link.owner, link.runId, now, link.run, link.log, link.picture, link.picture ? now + PICTURE_LIFE : null,
    ).toArray();
    return { ok: true, id: String(row.id), isNew, hasPicture: row.picture_until !== null };
  }

  /** Run id to link id, newest first. */
  list(owner: string): [string, string][] {
    return this.sql.exec("SELECT run_id, id FROM links WHERE owner = ? ORDER BY created_at DESC", owner).toArray()
      .map((row) => [String(row.run_id), String(row.id)]);
  }

  read(id: string, now: number): StoredLink | null {
    const [row] = this.sql.exec("SELECT id, created_at, run, log, picture_until FROM links WHERE id = ?", id).toArray();
    if (!row) return null;
    return {
      id: String(row.id),
      createdAt: Number(row.created_at),
      run: String(row.run),
      log: row.log === null ? null : String(row.log),
      hasPicture: row.picture_until !== null && Number(row.picture_until) > now,
    };
  }

  picture(id: string, now: number): ArrayBuffer | null {
    const [row] = this.sql.exec("SELECT picture FROM links WHERE id = ? AND picture_until > ?", id, now).toArray();
    return (row?.picture as ArrayBuffer | null | undefined) ?? null;
  }

  /** @param owner the player stopping their own link; null for the operator taking one down */
  stop(id: string, owner: string | null): "stopped" | "missing" | "not_yours" {
    const [row] = this.sql.exec("SELECT owner FROM links WHERE id = ?", id).toArray();
    if (!row) return "missing";
    if (owner !== null && row.owner !== owner) return "not_yours";
    this.sql.exec("DELETE FROM links WHERE id = ?", id);
    return "stopped";
  }

  /**
   * Stops whoever made this link from sharing, and takes down every link they
   * have. The link's id is all the operator needs to know, here and to undo it.
   * @returns how many links went, or null when nobody made such a link
   */
  block(id: string, now: number): number | null {
    const [link] = this.sql.exec("SELECT owner FROM links WHERE id = ?", id).toArray();
    if (!link) return this.count("SELECT COUNT(*) AS n FROM blocked WHERE link_id = ?", id) > 0 ? 0 : null;
    const owner = String(link.owner);
    this.sql.exec("INSERT INTO blocked (owner, link_id, at) VALUES (?, ?, ?) ON CONFLICT (owner) DO NOTHING", owner, id, now);
    return this.sql.exec("DELETE FROM links WHERE owner = ? RETURNING id", owner).toArray().length;
  }

  /** @returns false when there was no such block */
  unblock(id: string): boolean {
    return this.sql.exec("DELETE FROM blocked WHERE link_id = ? RETURNING link_id", id).toArray().length > 0;
  }

  /** Every block, newest first: the link it was made with, and when. */
  blocked(): { id: string; at: number }[] {
    return this.sql.exec("SELECT link_id, at FROM blocked ORDER BY at DESC").toArray()
      .map((row) => ({ id: String(row.link_id), at: Number(row.at) }));
  }

  /**
   * DELETE /account: every link goes, and today's count forgets who it was. A
   * block stays, or deleting the account would undo it.
   */
  forget(owner: string): void {
    this.sql.exec("DELETE FROM links WHERE owner = ?", owner);
    this.sql.exec("UPDATE copies SET owner = '' WHERE owner = ?", owner);
  }
}
