/**
 * Reads the resting pose out of a Spine 4.2 binary skeleton (.skel): bones,
 * slots, constraints, skins, and how each animation starts (skel-frames.mjs).
 * Slay the Spire 2 ships its enemies this way; build-foe-art.mjs draws them.
 * The first game's are JSON: skel-json.mjs gives the same shape.
 */

/** @typedef {{ name: string, parent: number, x: number, y: number, rotation: number, scaleX: number, scaleY: number, shearX: number, shearY: number, length: number, inherit: number }} Bone */
/** @typedef {{ name: string, bone: number, color: number[], attachment: string|null, blend: number }} Slot */
/** @typedef {{ bones: Bone[], slots: Slot[], ik: any[], transforms: any[], skins: Map<string, Map<number, Map<string, any>>>, animations?: Map<string, import("./skel-frames.mjs").FirstFrame> }} Skeleton */

import { readFirstFrames } from "./skel-frames.mjs";

const TYPES = ["region", "boundingbox", "mesh", "linkedmesh", "path", "point", "clipping"];

export class Reader {
  /** @param {Buffer} buffer */
  constructor(buffer) {
    this.buffer = buffer;
    this.at = 0;
    /** @type {string[]} */
    this.strings = [];
  }
  byte() { return this.buffer[this.at++]; }
  flag() { return this.byte() !== 0; }
  int8() { return (this.byte() << 24) >> 24; }
  int32() { this.at += 4; return this.buffer.readInt32BE(this.at - 4); }
  float() { this.at += 4; return this.buffer.readFloatBE(this.at - 4); }
  /** A positive number in one to five bytes. */
  int() {
    let value = 0;
    for (let shift = 0; shift < 35; shift += 7) {
      const b = this.byte();
      value |= (b & 0x7f) << shift;
      if (!(b & 0x80)) break;
    }
    return value >>> 0;
  }
  string() {
    const length = this.int();
    if (length === 0) return null;
    this.at += length - 1;
    return this.buffer.toString("utf8", this.at - length + 1, this.at);
  }
  ref() { const i = this.int(); return i === 0 ? null : this.strings[i - 1]; }
  /** @template T @param {number} n @param {() => T} read @returns {T[]} */
  times(n, read) { return Array.from({ length: n }, read); }
  /** @template T @param {() => T} read @returns {T[]} */
  list(read) { return this.times(this.int(), read); }
  color() { const c = this.int32() >>> 0; return [c >>> 24, (c >>> 16) & 255, (c >>> 8) & 255, c & 255].map((v) => v / 255); }
}

/** @param {Reader} r @param {boolean} isRich  the editor's own extras are in the file */
function readBones(r, isRich) {
  return Array.from({ length: r.int() }, (_, i) => {
    const bone = {
      name: r.string(), parent: i === 0 ? -1 : r.int(),
      rotation: r.float(), x: r.float(), y: r.float(), scaleX: r.float(), scaleY: r.float(), shearX: r.float(), shearY: r.float(),
      length: r.float(), inherit: r.byte(),
    };
    r.flag();
    if (isRich) { r.int32(); r.string(); r.flag(); }
    return bone;
  });
}

/** @param {Reader} r @param {boolean} isRich */
const readSlots = (r, isRich) => r.list(() => {
  const slot = { name: r.string(), bone: r.int(), color: r.color(), dark: r.int32(), attachment: r.ref(), blend: r.int() };
  if (isRich) r.flag();
  return slot;
});

/** @param {Reader} r */
const readIk = (r) => r.list(() => {
  const ik = { name: r.string(), order: r.int(), bones: r.list(() => r.int()), target: r.int(), mix: 0, bend: 1 };
  const flags = r.byte();
  ik.bend = flags & 2 ? 1 : -1;
  if (flags & 32) ik.mix = flags & 64 ? r.float() : 1;
  if (flags & 128) r.float();
  return ik;
});

/** @param {Reader} r */
const readTransforms = (r) => r.list(() => {
  const t = { name: r.string(), order: r.int(), bones: r.list(() => r.int()), target: r.int(), offset: {}, mix: {} };
  const flags = r.byte();
  t.isLocal = Boolean(flags & 2);
  t.isRelative = Boolean(flags & 4);
  ["rotation", "x", "y", "scaleX", "scaleY"].forEach((key, i) => { t.offset[key] = flags & (8 << i) ? r.float() : 0; });
  const more = r.byte();
  t.offset.shearY = more & 1 ? r.float() : 0;
  ["rotate", "x", "y", "scaleX", "scaleY", "shearY"].forEach((key, i) => { t.mix[key] = more & (2 << i) ? r.float() : 0; });
  return t;
});

/** Paths and physics do not move a resting pose here; they are only read past. @param {Reader} r */
function skipPathsAndPhysics(r) {
  r.list(() => {
    r.string(); r.int(); r.flag(); r.list(() => r.int()); r.int();
    if (r.byte() & 128) r.float();
    r.times(5, () => r.float());
  });
  r.list(() => {
    r.string(); r.int(); r.int();
    const flags = r.byte();
    for (const bit of [2, 4, 8, 16, 32, 64]) if (flags & bit) r.float();
    r.byte();
    r.times(3, () => r.float());
    if (flags & 128) r.float();
    r.times(2, () => r.float());
    if (r.byte() & 128) r.float();
  });
}

/** @param {Reader} r @param {boolean} isWeighted @returns {{ count: number, plain: number[]|null, weighted: Array<Array<[number, number, number, number]>>|null }} */
function readVertices(r, isWeighted) {
  const count = r.int();
  if (!isWeighted) return { count, plain: r.times(count * 2, () => r.float()), weighted: null };
  return { count, plain: null, weighted: r.times(count, () => r.list(() => [r.int(), r.float(), r.float(), r.float()])) };
}

/** @param {Reader} r */
const skipSequence = (r) => r.times(4, () => r.int());

/** @param {Reader} r @param {string} key @param {boolean} isRich */
function readAttachment(r, key, isRich) {
  const flags = r.byte();
  const type = TYPES[flags & 7];
  const name = flags & 8 ? r.ref() : key;
  const has = (bit) => Boolean(flags & bit);
  if (type === "region" || type === "mesh" || type === "linkedmesh") {
    const path = (has(16) ? r.ref() : null) ?? name;
    const color = has(32) ? r.color() : [1, 1, 1, 1];
    if (has(64)) skipSequence(r);
    if (type === "region") {
      const rotation = has(128) ? r.float() : 0;
      return { type, path, color, rotation, x: r.float(), y: r.float(), scaleX: r.float(), scaleY: r.float(), width: r.float(), height: r.float() };
    }
    if (type === "linkedmesh") {
      const linked = { type, path, color, skin: r.int(), parent: r.ref() };
      if (isRich) r.times(2, () => r.float());
      return linked;
    }
    const hull = r.int();
    const vertices = readVertices(r, has(128));
    const uvs = r.times(vertices.count * 2, () => r.float());
    const triangles = r.times((vertices.count * 2 - hull - 2) * 3, () => r.int());
    if (isRich) { r.list(() => r.int()); r.times(2, () => r.float()); }
    return { type, path, color, vertices, uvs, triangles };
  }
  if (type === "point") { r.times(3, () => r.float()); if (isRich) r.int32(); return { type }; }
  if (type === "path") {
    const vertices = readVertices(r, has(64));
    r.times(Math.floor((vertices.count * 2) / 6), () => r.float());
    if (isRich) r.int32();
    return { type };
  }
  const end = type === "clipping" ? r.int() : -1;
  const vertices = readVertices(r, has(16));
  if (isRich) r.int32();
  return { type, end, vertices };
}

/** @param {Reader} r @param {number} slotCount @param {boolean} isRich */
function readSkinSlots(r, slotCount, isRich) {
  const slots = new Map();
  for (let i = 0; i < slotCount; i++) {
    const slot = r.int();
    const entries = new Map();
    for (let n = r.int(); n > 0; n--) { const key = r.ref(); entries.set(key, readAttachment(r, key, isRich)); }
    slots.set(slot, entries);
  }
  return slots;
}

/** @param {Reader} r @param {boolean} isRich @returns {Array<[string, Map<number, Map<string, any>>]>} */
function readSkins(r, isRich) {
  /** @type {Array<[string, Map<number, Map<string, any>>]>} */
  const skins = [["default", readSkinSlots(r, r.int(), isRich)]];
  for (let n = r.int(); n > 0; n--) {
    const name = r.string();
    if (isRich) r.int32();
    r.times(5, () => r.list(() => r.int()));
    skins.push([name, readSkinSlots(r, r.int(), isRich)]);
  }
  return skins;
}

/** @param {Buffer} buffer @returns {Skeleton & { version: string }} */
export function readBinarySkeleton(buffer) {
  const r = new Reader(buffer);
  r.at = 8;
  const version = r.string();
  if (!version?.startsWith("4.2")) throw new Error(`a Spine ${version} skeleton; this reads 4.2`);
  r.times(5, () => r.float());
  const isRich = r.flag();
  if (isRich) { r.float(); r.string(); r.string(); }
  r.strings = r.list(() => r.string());
  const bones = readBones(r, isRich);
  const slots = readSlots(r, isRich);
  const ik = readIk(r);
  const transforms = readTransforms(r);
  skipPathsAndPhysics(r);
  const skins = readSkins(r, isRich);
  // A linked mesh borrows another skin's shape and keeps its own picture.
  for (const [, slotMap] of skins) for (const [slot, entries] of slotMap) for (const [key, att] of entries) {
    if (att.type !== "linkedmesh") continue;
    const parent = skins[att.skin]?.[1].get(slot)?.get(att.parent);
    if (parent) entries.set(key, { ...parent, path: att.path, color: att.color });
  }
  const events = r.list(() => {
    const event = { name: r.string() };
    r.int(); r.float(); r.string();
    event.hasSound = r.string() !== null;
    if (event.hasSound) r.times(2, () => r.float());
    return event;
  });
  const animations = new Map(r.list(() => [r.string(), readFirstFrames(r, events)]));
  return { version, bones, slots, ik, transforms, skins: new Map(skins), animations };
}
