/** Routes for run links (run-links.ts). */

import type { Env } from "./types";
import { isOperator } from "./admin";
import { requireSession } from "./auth";
import {
  blockSharer, createRunLink, listBlocked, listRunLinks, readRunLink, readRunLinkForm, readRunLinkPicture, stopRunLink, unblockSharer,
} from "./run-links";

function json(body: unknown, init: ResponseInit = {}): Response {
  return new Response(JSON.stringify(body), {
    ...init,
    headers: { "content-type": "application/json", "cache-control": "no-store", ...init.headers },
  });
}

async function make(req: Request, env: Env): Promise<Response> {
  const auth = await requireSession(req, env);
  if (auth instanceof Response) return auth;
  const form = await readRunLinkForm(req);
  if (!form.ok) return json({ error: form.error }, { status: form.status });
  const made = await createRunLink(env, auth.steamID, form);
  if (!made.ok) {
    const wait = made.retryAfterSec;
    return json(
      { error: made.error, ...(wait ? { retry_after_sec: wait } : {}) },
      { status: made.status, headers: wait ? { "retry-after": String(wait) } : {} },
    );
  }
  return json({ id: made.id, isNew: made.isNew, hasPicture: made.hasPicture }, { status: made.isNew ? 201 : 200 });
}

/** The operator's own routes. Null, so a plain 404, for everyone else and for any other path. */
async function handleBlockRoute(req: Request, env: Env, pathname: string): Promise<Response | null> {
  const id = pathname.match(/^\/run-links\/([A-Za-z0-9]{12})\/block$/)?.[1];
  const isList = pathname === "/run-links/blocked" && req.method === "GET";
  if ((!id && !isList) || !isOperator(req, env)) return null;
  if (!id) return json({ blocked: await listBlocked(env) });
  if (req.method === "POST") {
    const removed = await blockSharer(env, id);
    return removed === null ? json({ error: "not_found" }, { status: 404 }) : json({ ok: true, removed });
  }
  if (req.method !== "DELETE") return null;
  return (await unblockSharer(env, id)) ? json({ ok: true }) : json({ error: "not_found" }, { status: 404 });
}

/** @returns the response, or null when the path is not one of these */
export async function handleRunLinkRoute(req: Request, env: Env, pathname: string): Promise<Response | null> {
  const { method } = req;
  if (!env.RUN_LINKS) return json({ error: "links_unavailable" }, { status: 503 });
  if (pathname === "/run-links") {
    if (method === "POST") return make(req, env);
    if (method !== "GET") return null;
    const auth = await requireSession(req, env);
    return auth instanceof Response ? auth : json({ links: await listRunLinks(env, auth.steamID) });
  }

  const match = pathname.match(/^\/run-links\/([A-Za-z0-9]{12})(\/picture)?$/);
  if (!match) return handleBlockRoute(req, env, pathname);
  const [, id, wantsPicture] = match;

  if (wantsPicture) {
    if (method !== "GET") return null;
    const picture = await readRunLinkPicture(env, id);
    if (!picture) return json({ error: "not_found" }, { status: 404 });
    return new Response(picture, {
      headers: {
        "content-type": "image/jpeg",
        // Chat apps fetch it once and keep it; a re-shared run may redraw it.
        "cache-control": "public, max-age=3600",
        "x-content-type-options": "nosniff",
        "content-security-policy": "default-src 'none'",
      },
    });
  }
  if (method === "GET") {
    const link = await readRunLink(env, id);
    return link ? json(link) : json({ error: "not_found" }, { status: 404 });
  }
  if (method === "DELETE") {
    const auth = isOperator(req, env) ? null : await requireSession(req, env);
    if (auth instanceof Response) return auth;
    const outcome = await stopRunLink(env, auth && auth.steamID, id);
    if (outcome === "not_yours") return json({ error: "not_yours" }, { status: 403 });
    return outcome === "stopped" ? json({ ok: true }) : json({ error: "not_found" }, { status: 404 });
  }
  return null;
}
