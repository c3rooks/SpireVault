/**
 * Reads a Spine 3.4 JSON skeleton into the shape skel-binary.mjs gives, the
 * way the first game ships its enemies: bones, slots, skins and how each
 * animation starts.
 */

const OPAQUE = Object.freeze([1, 1, 1, 1]);
const BLENDS = Object.freeze({ normal: 0, additive: 1, multiply: 2, screen: 3 });
const START = 0.001;

/** @param {string|undefined} hex "ff8800ff" */
const color = (hex) => (hex ? [0, 2, 4, 6].map((at) => parseInt(hex.slice(at, at + 2) || "ff", 16) / 255) : [...OPAQUE]);

/** What a bone takes from its parent, in the 4.x numbering. @param {any} bone */
function inheritOf({ inheritRotation = true, inheritScale = true }) {
  if (inheritRotation && inheritScale) return 0;
  if (!inheritRotation && !inheritScale) return 1;
  return inheritScale ? 2 : 3;
}

/** @param {any} raw @param {(name: string) => number} boneAt */
function bone(raw, boneAt) {
  const { name, x = 0, y = 0, rotation = 0, scaleX = 1, scaleY = 1, shearX = 0, shearY = 0, length = 0 } = raw;
  return { name, parent: raw.parent ? boneAt(raw.parent) : -1, x, y, rotation, scaleX, scaleY, shearX, shearY, length, inherit: inheritOf(raw) };
}

/** Plain points, or for each point the bones that pull it: [n, bone, x, y, weight, ...]. @param {number[]} numbers @param {number} count */
function verticesOf(numbers, count) {
  if (numbers.length === count * 2) return { count, plain: numbers, weighted: null };
  const weighted = [];
  for (let i = 0; i < numbers.length;) {
    const pulls = numbers[i++];
    weighted.push(Array.from({ length: pulls }, (_, n) => numbers.slice(i + n * 4, i + n * 4 + 4)));
    i += pulls * 4;
  }
  return { count, plain: null, weighted };
}

/** @param {string} key @param {any} raw */
function attachment(key, raw) {
  const { type = "region", path = raw.name ?? key, x = 0, y = 0, rotation = 0, scaleX = 1, scaleY = 1, width = 32, height = 32 } = raw;
  if (type === "region") return { type, path, color: color(raw.color), x, y, rotation, scaleX, scaleY, width, height };
  if (type === "mesh") return { type, path, color: color(raw.color), uvs: raw.uvs, triangles: raw.triangles, vertices: verticesOf(raw.vertices, raw.uvs.length / 2) };
  return { type };
}

/** @param {any[]|undefined} keys @returns {any} the key an animation opens on, when it has one */
const opening = (keys) => (keys?.length && (keys[0].time ?? 0) <= START ? keys[0] : undefined);

/** @param {any} raw one animation @param {(name: string) => number} boneAt @param {(name: string) => number} slotAt */
function firstFrame(raw, boneAt, slotAt) {
  const bones = Object.entries(raw.bones ?? {}).map(([name, lines]) => {
    const [turn, move, size, lean] = [opening(lines.rotate), opening(lines.translate), opening(lines.scale), opening(lines.shear)];
    return [boneAt(name), {
      ...(turn ? { rotate: [turn.angle ?? 0] } : {}), ...(move ? { translate: [move.x ?? 0, move.y ?? 0] } : {}),
      ...(size ? { scale: [size.x ?? 1, size.y ?? 1] } : {}), ...(lean ? { shear: [lean.x ?? 0, lean.y ?? 0] } : {}),
    }];
  });
  const slots = Object.entries(raw.slots ?? {}).map(([name, lines]) => {
    const [swap, tint] = [opening(lines.attachment), opening(lines.color)];
    return [slotAt(name), { ...(swap ? { attachment: swap.name } : {}), ...(tint ? { color: color(tint.color) } : {}) }];
  });
  const deforms = Object.values(raw.deform ?? {}).flatMap((bySlot) => Object.entries(bySlot).flatMap(([slot, byName]) => Object.entries(byName).flatMap(([name, keys]) => {
    const key = opening(keys);
    return key?.vertices ? [{ slot: slotAt(slot), name, start: key.offset ?? 0, by: key.vertices }] : [];
  })));
  return { bones: new Map(bones), slots: new Map(slots), deforms, order: null };
}

/** @param {any} raw the parsed file @returns {import("./skel-binary.mjs").Skeleton} */
export function readJsonSkeleton(raw) {
  if (!raw?.skeleton?.spine?.startsWith("3.")) throw new Error(`a Spine ${raw?.skeleton?.spine} skeleton; this reads 3.x`);
  const boneAt = (name) => raw.bones.findIndex((b) => b.name === name);
  const slotAt = (name) => raw.slots.findIndex((s) => s.name === name);
  const skins = Object.entries(raw.skins ?? {}).map(([name, bySlot]) => [name, new Map(Object.entries(bySlot)
    .map(([slot, entries]) => [slotAt(slot), new Map(Object.entries(entries).map(([key, att]) => [key, attachment(key, att)]))]))]);
  return {
    bones: raw.bones.map((b) => bone(b, boneAt)),
    slots: raw.slots.map((s) => ({ name: s.name, bone: boneAt(s.bone), color: color(s.color), attachment: s.attachment ?? null, blend: BLENDS[s.blend] ?? 0 })),
    ik: [], transforms: [],
    skins: new Map(skins),
    animations: new Map(Object.entries(raw.animations ?? {}).map(([name, a]) => [name, firstFrame(a, boneAt, slotAt)])),
  };
}
