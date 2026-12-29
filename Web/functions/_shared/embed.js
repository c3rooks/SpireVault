/**
 * Link-preview tags: swaps the Open Graph and Twitter tags in the app's
 * index.html for a page's own, and leaves every other byte alone.
 *
 * Plain string work, no HTMLRewriter, so the checks in Web/scripts can run it
 * over the real index.html in Node.
 */

/** @param {unknown} text safe inside a double-quoted attribute */
export function escapeAttribute(text) {
  return String(text ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/**
 * @param {string} html the app's index.html
 * @param {{ title: string, description: string, image: string, url: string, color?: string }} embed plain text; escaped here
 * @returns {string} the same page with these tags; a tag the page does not have is skipped
 */
export function withEmbed(html, embed) {
  const tags = [
    ['property="og:title"', embed.title],
    ['property="og:description"', embed.description],
    ['property="og:image"', embed.image],
    ['property="og:url"', embed.url],
    ['name="twitter:title"', embed.title],
    ['name="twitter:description"', embed.description],
    ['name="twitter:image"', embed.image],
    // Discord paints a link card's edge in the page's theme color.
    ...(embed.color ? [['name="theme-color"', embed.color]] : []),
  ];
  return tags.reduce(
    (page, [key, value]) => page.replace(new RegExp(`(<meta ${key} content=")[^"]*(")`), (_all, open, close) => `${open}${escapeAttribute(value)}${close}`),
    html,
  );
}

/**
 * A page response with its HTML changed. The body is no longer the stored
 * file, so its length, validator and encoding are not carried over.
 * @param {Response} page @param {string} html @param {{ status?: number, headers?: Record<string, string> }} [extra]
 */
export function htmlResponse(page, html, extra = {}) {
  const headers = new Headers(page.headers);
  for (const name of ["content-length", "etag", "content-encoding"]) headers.delete(name);
  for (const [name, value] of Object.entries(extra.headers ?? {})) headers.set(name, value);
  return new Response(html, { status: extra.status ?? page.status, headers });
}
