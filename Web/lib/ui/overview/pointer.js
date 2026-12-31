// Whether small things on a graph can be pressed. A bar of a chart or a day
// of the calendar is far smaller than a fingertip, so it opens its runs only
// where the pointer is a fine one (a mouse, a trackpad, a keyboard beside
// it). On a touch screen the same things still show their tip on a tap.

/** @returns {boolean} true unless the main pointer is a finger */
export function hasFinePointer() {
  return typeof globalThis.matchMedia !== "function" || !globalThis.matchMedia("(pointer: coarse)").matches;
}
