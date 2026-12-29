/**
 * RunLinksDO: the one place shared runs live (`idFromName("global")`).
 *
 * A Durable Object with SQLite storage, like the co-op queue: it answers one
 * call at a time, so links and their limits cannot race, and it spends none
 * of the KV writes that sign-ins and run sync need.
 */

import { DurableObject } from "cloudflare:workers";
import type { Env } from "./types";
import { RunLinkStore, type MakeResult, type NewLink, type StoredLink } from "./run-links-store";

export class RunLinksDO extends DurableObject<Env> {
  private readonly store: RunLinkStore;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.store = new RunLinkStore(ctx.storage.sql);
  }

  make(link: NewLink): MakeResult { return this.store.make(link, Date.now()); }
  list(owner: string): [string, string][] { return this.store.list(owner); }
  read(id: string): StoredLink | null { return this.store.read(id, Date.now()); }
  picture(id: string): ArrayBuffer | null { return this.store.picture(id, Date.now()); }
  stop(id: string, owner: string | null): "stopped" | "missing" | "not_yours" { return this.store.stop(id, owner); }
  forget(owner: string): void { this.store.forget(owner); }
  block(id: string): number | null { return this.store.block(id, Date.now()); }
  unblock(id: string): boolean { return this.store.unblock(id); }
  blocked(): { id: string; at: number }[] { return this.store.blocked(); }
}
