/**
 * Reads a Spine/libGDX texture atlas, in the 4.x form (`bounds:`) and the
 * older one (`xy:`, `size:`) the first game uses.
 */

/** @typedef {{ page: string, x: number, y: number, w: number, h: number, offX: number, offY: number, origW: number, origH: number, degrees: number }} Region */

/** @param {string} text @returns {{ pages: Map<string, { w: number, h: number }>, regions: Map<string, Region> }} */
export function readAtlas(text) {
  const pages = new Map();
  const regions = new Map();
  let page = "";
  let name = "";
  /** @type {Record<string, string[]>} */
  let fields = {};
  const flush = () => {
    if (!name) return;
    const nums = (key) => fields[key]?.map(Number);
    const [x, y] = nums("bounds") ?? nums("xy") ?? [0, 0];
    const [w, h] = nums("bounds")?.slice(2) ?? nums("size") ?? [0, 0];
    const [offX, offY] = nums("offsets") ?? nums("offset") ?? [0, 0];
    const [origW, origH] = nums("offsets")?.slice(2) ?? nums("orig") ?? [w, h];
    const turn = fields.rotate?.[0] ?? "0";
    if (!regions.has(name)) regions.set(name, { page, x, y, w, h, offX, offY, origW, origH, degrees: turn === "true" ? 90 : Number(turn) || 0 });
    name = "";
  };
  let isPageHead = false;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) { flush(); page = ""; continue; }
    const field = /^([a-zA-Z]+):\s*(.*)$/.exec(line);
    if (field && (name || isPageHead)) {
      if (isPageHead && !name) { if (field[1] === "size") { const [w, h] = field[2].split(",").map(Number); pages.set(page, { w, h }); } }
      else fields[field[1]] = field[2].split(",").map((v) => v.trim());
      continue;
    }
    if (!page) { page = line; isPageHead = true; pages.set(page, { w: 0, h: 0 }); continue; }
    flush();
    isPageHead = false;
    name = line;
    fields = {};
  }
  flush();
  return { pages, regions };
}
