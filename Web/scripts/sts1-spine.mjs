// sts1-spine.mjs
// =========================================================================
// Draws one of the first game's climbers standing still, from the pieces the
// game ships: a Spine 3.4 skeleton (bones, slots, meshes) and its atlas.
// Only what those four files use is read: region and mesh attachments, plain
// or weighted, in the skeleton's setup pose.
//
// `posedTriangles` is pure and gives textured triangles; `drawInPage` runs in
// a browser page and paints them. Used by scripts/build-sts1-art.mjs.
// =========================================================================

/** @param {string} text a libGDX .atlas file @returns {Map<string, { x: number, y: number, w: number, h: number, isTurned: boolean }>} */
export function readAtlas(text) {
  const regions = new Map();
  let name = "";
  let at = /** @type {any} */ ({});
  for (const line of text.split(/\r?\n/)) {
    const field = /^\s+(\w+):\s*(.+)$/.exec(line);
    if (!field) {
      name = line.trim();
      at = {};
      continue;
    }
    const [, key, value] = field;
    const pair = value.split(",").map(Number);
    if (key === "rotate") at = { ...at, isTurned: value === "true" };
    if (key === "xy") at = { ...at, x: pair[0], y: pair[1] };
    if (key === "size") at = { ...at, w: pair[0], h: pair[1] };
    if (at.w && at.x !== undefined) regions.set(name, at);
  }
  return regions;
}

const RAD = Math.PI / 180;
const ROOT = Object.freeze({ a: 1, b: 0, c: 0, d: 1, x: 0, y: 0, turn: 0 });

/** @param {any} bone @param {any} parent the parent's place in the world */
function place(bone, parent) {
  const turn = bone.rotation ?? 0;
  const [sx, sy] = [bone.scaleX ?? 1, bone.scaleY ?? 1];
  const local = { a: Math.cos(turn * RAD) * sx, b: Math.cos((turn + 90) * RAD) * sy, c: Math.sin(turn * RAD) * sx, d: Math.sin((turn + 90) * RAD) * sy };
  const [x, y] = [bone.x ?? 0, bone.y ?? 0];
  const spot = { x: parent.a * x + parent.b * y + parent.x, y: parent.c * x + parent.d * y + parent.y };
  if (bone.inheritRotation === false) return { ...local, ...spot };
  return {
    a: parent.a * local.a + parent.b * local.c, b: parent.a * local.b + parent.b * local.d,
    c: parent.c * local.a + parent.d * local.c, d: parent.c * local.b + parent.d * local.d, ...spot,
  };
}

/** @param {any} at @param {number} x @param {number} y */
const world = (at, x, y) => [at.a * x + at.b * y + at.x, at.c * x + at.d * y + at.y];

/** @param {any} mesh @param {any} slotAt @param {any[]} places every bone, in file order */
function meshPoints(mesh, slotAt, places) {
  const raw = mesh.vertices;
  if (raw.length === mesh.uvs.length) {
    return Array.from({ length: raw.length / 2 }, (_, i) => world(slotAt, raw[i * 2], raw[i * 2 + 1]));
  }
  const points = [];
  for (let i = 0; i < raw.length;) {
    const count = raw[i];
    let [px, py] = [0, 0];
    for (let n = 0; n < count; n += 1) {
      const [bone, x, y, weight] = raw.slice(i + 1 + n * 4, i + 5 + n * 4);
      const [wx, wy] = world(places[bone], x, y);
      px += wx * weight;
      py += wy * weight;
    }
    points.push([px, py]);
    i += 1 + count * 4;
  }
  return points;
}

/** @param {any} part a region attachment @param {any} slotAt */
function regionPoints(part, slotAt) {
  const own = place({ x: part.x, y: part.y, rotation: part.rotation, scaleX: part.scaleX, scaleY: part.scaleY }, ROOT);
  const [w, h] = [part.width / 2, part.height / 2];
  return [[-w, h], [w, h], [w, -h], [-w, -h]].map(([x, y]) => world(slotAt, ...world(own, x, y)));
}

/** @param {any} region @param {number} u @param {number} v @returns {[number, number]} pixels in the atlas */
const texel = (region, u, v) => (region.isTurned ? [region.x + v * region.h, region.y + (1 - u) * region.w] : [region.x + u * region.w, region.y + v * region.h]);

/**
 * @param {any} skeleton the parsed skeleton.json @param {ReturnType<typeof readAtlas>} atlas @param {string[]} [hidden] slots to leave out
 * @returns {Array<{ to: number[][], from: number[][] }>} triangles in drawing order; `to` in the world (y up), `from` in atlas pixels
 */
export function posedTriangles(skeleton, atlas, hidden = []) {
  const byName = new Map();
  const places = skeleton.bones.map((bone) => {
    const at = place(bone, bone.parent ? byName.get(bone.parent) : ROOT);
    byName.set(bone.name, at);
    return at;
  });
  return skeleton.slots.filter((slot) => slot.attachment && !hidden.includes(slot.name)).flatMap((slot) => {
    const part = skeleton.skins.default[slot.name]?.[slot.attachment];
    const region = atlas.get(part?.path ?? part?.name ?? slot.attachment);
    if (!part || !region) return [];
    const slotAt = byName.get(slot.bone);
    const isMesh = part.type === "mesh";
    const to = isMesh ? meshPoints(part, slotAt, places) : regionPoints(part, slotAt);
    const uvs = isMesh ? part.uvs : [0, 0, 1, 0, 1, 1, 0, 1];
    const from = to.map((_, i) => texel(region, uvs[i * 2], uvs[i * 2 + 1]));
    const corners = isMesh ? part.triangles : [0, 1, 2, 2, 3, 0];
    return Array.from({ length: corners.length / 3 }, (_, t) => {
      const three = corners.slice(t * 3, t * 3 + 3);
      return { to: three.map((i) => to[i]), from: three.map((i) => from[i]) };
    });
  });
}

/**
 * Runs in the page: paints the triangles and hands back a PNG cut to its ink.
 * @param {{ atlasUrl: string, triangles: ReturnType<typeof posedTriangles>, zoom: number }} job
 * @returns {Promise<{ url: string, width: number, height: number }>}
 */
export async function drawInPage({ atlasUrl, triangles, zoom }) {
  const image = new Image();
  image.src = atlasUrl;
  await image.decode();
  const xs = triangles.flatMap((t) => t.to.map((p) => p[0]));
  const ys = triangles.flatMap((t) => t.to.map((p) => p[1]));
  const [left, top] = [Math.min(...xs) - 2, Math.max(...ys) + 2];
  const canvas = new OffscreenCanvas(Math.ceil((Math.max(...xs) - left + 2) * zoom), Math.ceil((top - Math.min(...ys) + 2) * zoom));
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("no canvas");
  ctx.imageSmoothingQuality = "high";
  /** Seams between triangles close when each is drawn a hair larger. */
  const swell = 0.6;
  for (const { to, from } of triangles) {
    const p = to.map(([x, y]) => [(x - left) * zoom, (top - y) * zoom]);
    const [[u0, v0], [u1, v1], [u2, v2]] = from;
    const det = (u1 - u0) * (v2 - v0) - (u2 - u0) * (v1 - v0);
    if (Math.abs(det) < 1e-6) continue;
    const solve = (k) => {
      const [d1, d2] = [p[1][k] - p[0][k], p[2][k] - p[0][k]];
      return [(d1 * (v2 - v0) - d2 * (v1 - v0)) / det, (d2 * (u1 - u0) - d1 * (u2 - u0)) / det];
    };
    const [a, c] = solve(0);
    const [b, d] = solve(1);
    const mid = [0, 1].map((k) => (p[0][k] + p[1][k] + p[2][k]) / 3);
    ctx.save();
    ctx.beginPath();
    p.forEach((q, i) => {
      const [dx, dy] = [q[0] - mid[0], q[1] - mid[1]];
      const far = Math.hypot(dx, dy) || 1;
      const out = [q[0] + (dx / far) * swell, q[1] + (dy / far) * swell];
      if (i === 0) ctx.moveTo(out[0], out[1]);
      else ctx.lineTo(out[0], out[1]);
    });
    ctx.clip();
    ctx.setTransform(a, b, c, d, p[0][0] - a * u0 - c * v0, p[0][1] - b * u0 - d * v0);
    ctx.drawImage(image, 0, 0);
    ctx.restore();
  }
  const blob = await canvas.convertToBlob({ type: "image/png" });
  const url = await new Promise((done) => {
    const reader = new FileReader();
    reader.onload = () => done(String(reader.result));
    reader.readAsDataURL(blob);
  });
  return { url, width: canvas.width, height: canvas.height };
}
