/**
 * GET /r/<id> — a shared run.
 *
 * The page is the app itself (the same index.html every path gets), which
 * reads the id from the address and opens the run. This only adds the run's
 * own link preview, so the link pasted into Discord shows that run. If
 * anything here goes wrong the untouched page is served.
 */
import { getWorkerOrigin } from "../_shared/cookie.js";
import { htmlResponse, withEmbed } from "../_shared/embed.js";
import { RUN_LINK_ID, runEmbed } from "../_shared/run-embed.js";

/** A link is for the people it was sent to, not for search engines. */
const UNLISTED = { "x-robots-tag": "noindex", "cache-control": "no-store" };

/** A Slay the Spire run opens on that game's side of the app (lib/game.js reads it). @param {string} html @param {any} link */
function onItsGame(html, link) {
  return String(link?.run?.id ?? "").startsWith("s1-") ? html.replace("<html", '<html data-game="1"') : html;
}

export async function onRequestGet(context) {
  const page = await context.next();
  const type = page.headers.get("content-type") || "";
  if (!page.ok || !type.includes("text/html")) return page;
  const id = String(context.params.id || "");
  try {
    const html = await page.clone().text();
    if (!RUN_LINK_ID.test(id)) return htmlResponse(page, html, { status: 404, headers: UNLISTED });
    const reply = await fetch(`${getWorkerOrigin(context.env)}/run-links/${id}`);
    if (reply.status === 404) return htmlResponse(page, html, { status: 404, headers: UNLISTED });
    if (!reply.ok) return htmlResponse(page, html, { headers: UNLISTED });
    const link = await reply.json();
    const embed = runEmbed(link, new URL(context.request.url).origin);
    return htmlResponse(page, onItsGame(withEmbed(html, embed), link), { headers: UNLISTED });
  } catch {
    return new Response(page.body, { status: page.status, headers: { ...Object.fromEntries(page.headers), ...UNLISTED } });
  }
}
