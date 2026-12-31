/**
 * How each animation of a Spine 4.2 binary skeleton starts: the first key of
 * every timeline, and nothing after it. Some enemies only come together in
 * their idle animation (Vantom's ink, the Ceremonial Beast), so their picture
 * is that pose. Everything else in an animation is read past.
 */

/**
 * @typedef {{ slots: Map<number, { attachment?: string|null, color?: number[] }>, bones: Map<number, Record<string, number[]>>,
 *             deforms: Array<{ slot: number, name: string, start: number, by: number[] }>, order: Array<[number, number]>|null }} FirstFrame
 */

const CURVE_BEZIER = 2;
/** Channels a bone timeline carries, by its type: rotate, translate, x, y, scale, x, y, shear, x, y. */
const BONE_CHANNELS = [1, 2, 1, 1, 2, 1, 1, 2, 1, 1];
const BONE_NAMES = ["rotate", "translate", "translatex", "translatey", "scale", "scalex", "scaley", "shear", "shearx", "sheary"];
const BONE_INHERIT = 10;
/** Bytes a color timeline carries: rgba, rgb, rgba2, rgb2, alpha. */
const COLOR_BYTES = { 1: 4, 2: 3, 3: 7, 4: 6, 5: 1 };
const PHYSICS_RESET = 8;
/** A key this early is the start; a later one has not happened yet. */
const START = 0.001;

/** Keys of `size` values with curves between them. @param {any} r @param {number} count @param {() => number} value @param {number} size @returns {{ time: number, values: number[] }} the first */
function keys(r, count, value, size) {
  const first = { time: r.float(), values: r.times(size, value) };
  for (let i = 1; i < count; i++) {
    r.float();
    r.times(size, value);
    if (r.int8() === CURVE_BEZIER) r.times(size * 4, () => r.float());
  }
  return first;
}

/** @param {any} r @param {FirstFrame} into */
function slotTimelines(r, into) {
  r.list(() => {
    const slot = r.int();
    const state = {};
    r.list(() => {
      const type = r.byte();
      const count = r.int();
      if (type === 0) {
        r.times(count, () => ({ time: r.float(), name: r.ref() })).filter((key) => key.time <= START).forEach((key) => { state.attachment = key.name; });
        return;
      }
      r.int();
      const size = COLOR_BYTES[type];
      const first = keys(r, count, () => r.byte() / 255, size);
      if (first.time > START) return;
      if (type === 5) state.alpha = first.values[0];
      else state.color = type === 2 || type === 4 ? first.values.slice(0, 3) : first.values.slice(0, 4);
    });
    into.slots.set(slot, state);
  });
}

/** @param {any} r @param {FirstFrame} into */
function boneTimelines(r, into) {
  r.list(() => {
    const bone = r.int();
    const state = {};
    r.list(() => {
      const type = r.byte();
      const count = r.int();
      if (type === BONE_INHERIT) { r.times(count, () => { r.float(); r.byte(); }); return; }
      r.int();
      const first = keys(r, count, () => r.float(), BONE_CHANNELS[type]);
      // Before its first key a timeline holds that key's value for bones that loop.
      if (first.time <= START) state[BONE_NAMES[type]] = first.values;
    });
    into.bones.set(bone, state);
  });
}

/** @param {any} r */
function skipConstraints(r) {
  r.list(() => {
    r.int();
    const count = r.int();
    r.int();
    const key = () => { const flags = r.byte(); r.float(); if (flags & 1 && flags & 2) r.float(); if (flags & 4) r.float(); return flags; };
    key();
    for (let i = 1; i < count; i++) if (key() & 128) r.times(8, () => r.float());
  });
  r.list(() => { r.int(); const count = r.int(); r.int(); keys(r, count, () => r.float(), 6); });
  r.list(() => {
    r.int();
    r.list(() => { const type = r.byte(); const count = r.int(); r.int(); keys(r, count, () => r.float(), type === 2 ? 3 : 1); });
  });
  r.list(() => {
    r.int();
    r.list(() => {
      const type = r.byte();
      const count = r.int();
      if (type === PHYSICS_RESET) { r.times(count, () => r.float()); return; }
      r.int();
      keys(r, count, () => r.float(), 1);
    });
  });
}

/** @param {any} r @param {FirstFrame} into */
function shapeTimelines(r, into) {
  r.list(() => {
    r.int();
    r.list(() => {
      const slot = r.int();
      r.list(() => {
        const name = r.ref();
        const type = r.byte();
        const count = r.int();
        if (type === 1) { r.times(count, () => { r.float(); r.int32(); r.float(); }); return; }
        r.int();
        const time = r.float();
        for (let i = 0; i < count; i++) {
          const length = r.int();
          const start = length === 0 ? 0 : r.int();
          const by = r.times(length, () => r.float());
          if (i === 0 && time <= START && length > 0) into.deforms.push({ slot, name, start, by });
          if (i === count - 1) break;
          r.float();
          if (r.int8() === CURVE_BEZIER) r.times(4, () => r.float());
        }
      });
    });
  });
}

/** @param {any} r skel-binary.mjs Reader @param {Array<{ hasSound: boolean }>} events @returns {FirstFrame} */
export function readFirstFrames(r, events) {
  /** @type {FirstFrame} */
  const into = { slots: new Map(), bones: new Map(), deforms: [], order: null };
  r.int();
  slotTimelines(r, into);
  boneTimelines(r, into);
  skipConstraints(r);
  shapeTimelines(r, into);
  r.list(() => {
    const time = r.float();
    const moves = r.list(() => /** @type {[number, number]} */ ([r.int(), r.int()]));
    if (time <= START) into.order = moves;
  });
  r.list(() => {
    r.float();
    const event = events[r.int()];
    r.int(); r.float(); r.string();
    if (event?.hasSound) r.times(2, () => r.float());
  });
  return into;
}
