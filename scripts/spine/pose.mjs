/**
 * A skeleton at rest as triangles to draw: every bone's place in the world,
 * then each slot's picture on it. The shapes come from skel-binary.mjs or
 * skel-json.mjs, the pictures' places on the page from atlas.mjs.
 */

const RAD = Math.PI / 180;
const INHERIT = Object.freeze({ normal: 0, onlyTranslation: 1, noRotationOrReflection: 2, noScale: 3, noScaleOrReflection: 4 });

/** @typedef {{ a: number, b: number, c: number, d: number, x: number, y: number }} World */

/** @param {import("./skel-binary.mjs").Bone} bone @param {World|null} parent @returns {World} */
function worldOf(bone, parent) {
  const { rotation, scaleX, scaleY, shearX, shearY } = bone;
  const rx = (rotation + shearX) * RAD;
  const ry = (rotation + 90 + shearY) * RAD;
  const [la, lb, lc, ld] = [Math.cos(rx) * scaleX, Math.cos(ry) * scaleY, Math.sin(rx) * scaleX, Math.sin(ry) * scaleY];
  if (!parent) return { a: la, b: lb, c: lc, d: ld, x: bone.x, y: bone.y };
  const { a: pa, b: pb, c: pc, d: pd } = parent;
  const x = pa * bone.x + pb * bone.y + parent.x;
  const y = pc * bone.x + pd * bone.y + parent.y;
  if (bone.inherit === INHERIT.onlyTranslation) return { a: la, b: lb, c: lc, d: ld, x, y };
  if (bone.inherit === INHERIT.noRotationOrReflection) {
    const s = Math.abs(pa * pd - pb * pc) / Math.max(1e-9, pa * pa + pc * pc);
    const [nb, nd] = [pc * s, pa * s];
    const turn = rotation - Math.atan2(pc, pa) / RAD;
    const [ax, ay] = [(turn + shearX) * RAD, (turn + shearY + 90) * RAD];
    const [ma, mb, mc, md] = [Math.cos(ax) * scaleX, Math.cos(ay) * scaleY, Math.sin(ax) * scaleX, Math.sin(ay) * scaleY];
    return { a: pa * ma - nb * mc, b: pa * mb - nb * md, c: pc * ma + nd * mc, d: pc * mb + nd * md, x, y };
  }
  if (bone.inherit === INHERIT.noScale || bone.inherit === INHERIT.noScaleOrReflection) {
    const [cos, sin] = [Math.cos(rotation * RAD), Math.sin(rotation * RAD)];
    let [za, zc] = [pa * cos + pb * sin, pc * cos + pd * sin];
    const size = Math.hypot(za, zc) || 1;
    [za, zc] = [za / size, zc / size];
    const isFlipped = bone.inherit === INHERIT.noScale && pa * pd - pb * pc < 0;
    const r = Math.PI / 2 + Math.atan2(zc, za);
    const len = isFlipped ? -1 : 1;
    const [zb, zd] = [Math.cos(r) * len, Math.sin(r) * len];
    const [ma, mb, mc, md] = [Math.cos(shearX * RAD) * scaleX, Math.cos((90 + shearY) * RAD) * scaleY, Math.sin(shearX * RAD) * scaleX, Math.sin((90 + shearY) * RAD) * scaleY];
    return { a: za * ma + zb * mc, b: za * mb + zb * md, c: zc * ma + zd * mc, d: zc * mb + zd * md, x, y };
  }
  return { a: pa * la + pb * lc, b: pa * lb + pb * ld, c: pc * la + pd * lc, d: pc * lb + pd * ld, x, y };
}

/** @param {ReadonlyArray<import("./skel-binary.mjs").Bone>} bones @returns {World[]} */
export function worldsOf(bones) {
  /** @type {World[]} */
  const worlds = [];
  for (const bone of bones) worlds.push(worldOf(bone, bone.parent < 0 ? null : worlds[bone.parent]));
  return worlds;
}

/** @param {World} w @param {number} x @param {number} y */
const toWorld = (w, x, y) => [w.a * x + w.b * y + w.x, w.c * x + w.d * y + w.y];

/** @param {any} vertices @param {World} own @param {World[]} worlds @returns {number[]} */
function placed({ plain, weighted }, own, worlds) {
  if (plain) return Array.from({ length: plain.length / 2 }, (_, i) => toWorld(own, plain[i * 2], plain[i * 2 + 1])).flat();
  return weighted.flatMap((pulls) => pulls.reduce(([x, y], [bone, vx, vy, weight]) => {
    const [wx, wy] = toWorld(worlds[bone], vx, vy);
    return [x + wx * weight, y + wy * weight];
  }, [0, 0]));
}

/** @param {any} att @param {import("./atlas.mjs").Region} region @param {World} own @param {{ w: number, h: number }} page */
function regionMesh(att, region, own, page) {
  const [sx, sy] = [(att.width / region.origW) * att.scaleX, (att.height / region.origH) * att.scaleY];
  const x1 = (-att.width / 2) * att.scaleX + region.offX * sx;
  const y1 = (-att.height / 2) * att.scaleY + region.offY * sy;
  const [x2, y2] = [x1 + region.w * sx, y1 + region.h * sy];
  const [cos, sin] = [Math.cos(att.rotation * RAD), Math.sin(att.rotation * RAD)];
  const xy = [[x1, y1], [x1, y2], [x2, y2], [x2, y1]].flatMap(([x, y]) => toWorld(own, x * cos - y * sin + att.x, x * sin + y * cos + att.y));
  const isTurned = region.degrees === 90;
  const [u, v] = [region.x / page.w, region.y / page.h];
  const [u2, v2] = [(region.x + (isTurned ? region.h : region.w)) / page.w, (region.y + (isTurned ? region.w : region.h)) / page.h];
  const uv = isTurned ? [u2, v2, u, v2, u, v, u2, v] : [u, v2, u, v, u2, v, u2, v2];
  return { xy, uv, tri: [0, 1, 2, 2, 3, 0] };
}

/** @param {number[]} uvs @param {import("./atlas.mjs").Region} r @param {{ w: number, h: number }} page */
function meshUvs(uvs, r, page) {
  const each = (map) => Array.from({ length: uvs.length / 2 }, (_, i) => map(uvs[i * 2], uvs[i * 2 + 1])).flat();
  if (r.degrees === 90) {
    const u = (r.x - (r.origH - r.offY - r.h)) / page.w;
    const v = (r.y - (r.origW - r.offX - r.w)) / page.h;
    return each((s, t) => [u + (t * r.origH) / page.w, v + ((1 - s) * r.origW) / page.h]);
  }
  if (r.degrees === 180) {
    const u = (r.x - (r.origW - r.offX - r.w)) / page.w;
    const v = (r.y - r.offY) / page.h;
    return each((s, t) => [u + ((1 - s) * r.origW) / page.w, v + ((1 - t) * r.origH) / page.h]);
  }
  if (r.degrees === 270) {
    const u = (r.x - r.offY) / page.w;
    const v = (r.y - r.offX) / page.h;
    return each((s, t) => [u + ((1 - t) * r.origH) / page.w, v + (s * r.origW) / page.h]);
  }
  const u = (r.x - r.offX) / page.w;
  const v = (r.y - (r.origH - r.offY - r.h)) / page.h;
  return each((s, t) => [u + (s * r.origW) / page.w, v + (t * r.origH) / page.h]);
}

/**
 * The skeleton as an animation starts it.
 * @param {import("./skel-binary.mjs").Skeleton} skeleton @param {string} name @returns {import("./skel-binary.mjs").Skeleton}
 */
export function startOf(skeleton, name) {
  const frame = skeleton.animations?.get(name);
  if (!frame) throw new Error(`no animation ${name}; it has ${[...(skeleton.animations?.keys() ?? [])].join(", ")}`);
  const one = (list, at = 0, other = 0) => list?.[at] ?? other;
  const bones = skeleton.bones.map((bone, i) => {
    const f = frame.bones.get(i) ?? {};
    return {
      ...bone,
      rotation: bone.rotation + one(f.rotate),
      x: bone.x + one(f.translate) + one(f.translatex), y: bone.y + one(f.translate, 1) + one(f.translatey),
      scaleX: bone.scaleX * one(f.scale, 0, 1) * one(f.scalex, 0, 1), scaleY: bone.scaleY * one(f.scale, 1, 1) * one(f.scaley, 0, 1),
      shearX: bone.shearX + one(f.shear) + one(f.shearx), shearY: bone.shearY + one(f.shear, 1) + one(f.sheary),
    };
  });
  const slots = skeleton.slots.map((slot, i) => {
    const f = frame.slots.get(i);
    if (!f) return slot;
    const color = [...(f.color ?? slot.color.slice(0, 3)), ...slot.color.slice(f.color?.length ?? 3)];
    return { ...slot, attachment: f.attachment === undefined ? slot.attachment : f.attachment, color: f.alpha === undefined ? color : [...color.slice(0, 3), f.alpha] };
  });
  return { ...skeleton, bones, slots, deforms: frame.deforms, order: frame.order };
}

/** Which slot is drawn when, after an animation moved some. @param {number} count @param {Array<[number, number]>|null|undefined} moves @returns {number[]} */
function drawOrder(count, moves) {
  if (!moves) return Array.from({ length: count }, (_, i) => i);
  const order = new Array(count).fill(-1);
  const moved = new Set(moves.map(([slot]) => slot));
  for (const [slot, by] of moves) order[(slot + by) % (2 ** 32)] = slot;
  const rest = Array.from({ length: count }, (_, i) => i).filter((i) => !moved.has(i));
  return order.map((slot) => (slot === -1 ? rest.shift() : slot));
}

/** A mesh with an animation's push on its points. @param {any} vertices @param {{ start: number, by: number[] }|undefined} deform */
function pushed(vertices, deform) {
  if (!deform) return vertices;
  const at = (i) => deform.by[i - deform.start] ?? 0;
  if (vertices.plain) return { ...vertices, plain: vertices.plain.map((v, i) => v + at(i)) };
  let i = 0;
  return { ...vertices, weighted: vertices.weighted.map((pulls) => pulls.map(([bone, x, y, w]) => { const next = [bone, x + at(i), y + at(i + 1), w]; i += 2; return next; })) };
}

/**
 * @param {import("./skel-binary.mjs").Skeleton} skeleton
 * @param {ReturnType<typeof import("./atlas.mjs").readAtlas>} atlas
 * @param {{ skins?: string[], leaveOut?: RegExp }} [options] skins on top of the default one, first match wins; slots to leave out (a painted floor shadow)
 * @returns {{ parts: Array<{ slot: string, page: string, xy: number[], uv: number[], tri: number[], color: number[], blend: number }>, missing: string[] }}
 */
export function partsOf(skeleton, atlas, { skins = [], leaveOut } = {}) {
  const worlds = worldsOf(skeleton.bones);
  const order = [...skins, "default"].map((name) => skeleton.skins.get(name)).filter(Boolean);
  const missing = [];
  const parts = drawOrder(skeleton.slots.length, skeleton.order).flatMap((i) => {
    const slot = skeleton.slots[i];
    if (slot.color[3] < 0.01) return [];
    if (!slot.attachment || leaveOut?.test(slot.name) || leaveOut?.test(slot.attachment)) return [];
    const att = order.map((skin) => skin.get(i)?.get(slot.attachment)).find(Boolean);
    if (!att || (att.type !== "region" && att.type !== "mesh")) return [];
    const region = atlas.regions.get(att.path);
    if (!region) { missing.push(`${slot.name}: ${att.path}`); return []; }
    const page = atlas.pages.get(region.page);
    const own = worlds[slot.bone];
    const push = skeleton.deforms?.find((d) => d.slot === i && d.name === slot.attachment);
    const shape = att.type === "region" ? regionMesh(att, region, own, page) : { xy: placed(pushed(att.vertices, push), own, worlds), uv: meshUvs(att.uvs, region, page), tri: att.triangles };
    return [{ slot: slot.name, page: region.page, ...shape, color: slot.color.map((c, n) => c * att.color[n]), blend: slot.blend }];
  });
  return { parts, missing };
}
