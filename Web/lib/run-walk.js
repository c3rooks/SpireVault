// run-walk.js
// =========================================================================
// Opening the floors of a run's path. A mouse only has to pass over a room to
// see its floor; a press holds it. On a wide page the floor opens over what is
// under the path, as in the game's own Run History, and is gone again when the
// pointer leaves; a press keeps it there until the next press, Escape or a
// press elsewhere, so the cards in it can be reached. Beside a short path and
// on a phone the floor has a place of its own (lib/run-board.css decides), and
// leaving a room brings the picked one back: to reach a floor's cards the
// pointer crosses other rooms, so only a press may change what stays. The run page and the Overview's
// Last run widget each hand over the area their paths are drawn in; the markup
// comes from lib/run-board.js.
// =========================================================================

const PATH = "[data-walk]";
const ROOM = "[data-floor]";
const PANEL = "[data-walk-panel]";
const PICKED = `${ROOM}[aria-pressed="true"]`;
/** Crossing the path on the way elsewhere opens nothing. */
const LOOK_DELAY_MS = 60;
const GAP = 10;
const EDGE = 8;

/** @typedef {{ path: HTMLElement, panel: HTMLElement }} Walk */

/** @param {EventTarget|null} target @returns {HTMLElement|null} */
const roomOf = (target) => (target instanceof Element ? target.closest(`${PATH} ${ROOM}`) : null);

/** @param {EventTarget|null} inside @returns {Walk|null} */
function walkOf(inside) {
  const path = inside instanceof Element ? inside.closest(PATH) : null;
  const panel = path?.querySelector(PANEL);
  return path instanceof HTMLElement && panel instanceof HTMLElement ? { path, panel } : null;
}

/** @param {Node} box @param {EventTarget|null} target */
const holds = (box, target) => target instanceof Node && box.contains(target);

/** Whether the floor opens over the page here, rather than in a place of its own. @param {Walk} walk */
const opensOver = ({ panel }) => getComputedStyle(panel).position === "absolute";

/** @param {Walk} walk */
const isHeld = ({ path }) => path.dataset.open === "held";

/** What of the page can be seen around the path: the window, or the part of it that scrolls. @param {HTMLElement} path */
function viewOf(path) {
  for (let box = path.parentElement; box && box !== document.body; box = box.parentElement) {
    if (!/auto|scroll/.test(getComputedStyle(box).overflowY)) continue;
    const { top, bottom } = box.getBoundingClientRect();
    return { top: Math.max(0, top), bottom: Math.min(innerHeight, bottom) };
  }
  return { top: 0, bottom: innerHeight };
}

/** Under the path at the room, or over the path where only that fits. @param {Walk} walk @param {HTMLElement} room */
function place({ path, panel }, room) {
  const [walk, at] = [path.getBoundingClientRect(), room.getBoundingClientRect()];
  const { offsetWidth: width, offsetHeight: height } = panel;
  const left = Math.max(0, Math.min(walk.width - width, at.left + at.width / 2 - walk.left - width / 2));
  const view = viewOf(path);
  const isTight = walk.bottom + GAP + height + EDGE > view.bottom;
  panel.style.setProperty("--rb-x", `${Math.round(left)}px`);
  panel.dataset.side = isTight && walk.top - GAP - height - EDGE >= view.top ? "over" : "under";
}

/** @param {HTMLElement} room */
function pick(room) {
  room.closest(PATH)?.querySelectorAll(PICKED).forEach((other) => other.setAttribute("aria-pressed", "false"));
  room.setAttribute("aria-pressed", "true");
}

/** @param {HTMLElement} path @param {HTMLElement|null} open the room whose floor is open over the page */
const markOpen = (path, open) => path.querySelectorAll(ROOM).forEach((room) => room.classList.toggle("is-open", room === open));

/**
 * What the path does, apart from what the mouse and the keyboard ask of it.
 * @param {{ drawFloor: (floor: number) => string, onDraw?: () => void }} options as for createWalk
 */
function createFloors({ drawFloor, onDraw }) {
  /** @param {Walk} walk @param {HTMLElement} room @returns {boolean} whether the panel now shows it */
  const draw = ({ panel }, room) => {
    const floor = room.dataset.floor ?? "";
    if (panel.dataset.shows === floor) return true;
    const html = drawFloor(Number(floor));
    if (!html) return false;
    onDraw?.();
    panel.innerHTML = html;
    panel.dataset.shows = floor;
    panel.setAttribute("aria-label", `Floor ${floor}`);
    return true;
  };
  const close = (/** @type {Walk} */ { path }) => {
    if (!path.dataset.open) return;
    onDraw?.();
    delete path.dataset.open;
    markOpen(path, null);
  };
  return {
    close,
    /** @param {HTMLElement} room @param {"look"|"held"} how */
    show(room, how) {
      const walk = room.isConnected ? walkOf(room) : null;
      if (!walk || !draw(walk, room) || !opensOver(walk)) return;
      markOpen(walk.path, room);
      walk.path.dataset.open = how;
      place(walk, room);
    },
    /** Back to how it was before the pointer or the keyboard came by. @param {Walk} walk */
    leave(walk) {
      if (isHeld(walk)) return;
      if (opensOver(walk)) return close(walk);
      const picked = walk.path.querySelector(PICKED);
      if (picked instanceof HTMLElement) draw(walk, picked);
    },
  };
}

/** @typedef {ReturnType<typeof createFloors>} Floors */

/** Passing over a room looks at its floor. @param {HTMLElement} area @param {Floors} floors @returns {() => void} forgets a room the pointer has only just reached */
function followMouse(area, floors) {
  let timer = 0;
  const forget = () => clearTimeout(timer);
  area.addEventListener("pointerover", (e) => {
    const room = roomOf(e.target);
    const walk = walkOf(room);
    if (!room || !walk || e.pointerType !== "mouse" || isHeld(walk)) return;
    forget();
    if (walk.path.dataset.open || !opensOver(walk)) floors.show(room, "look");
    else timer = window.setTimeout(() => floors.show(room, "look"), LOOK_DELAY_MS);
  });
  area.addEventListener("pointerout", (e) => {
    const walk = walkOf(roomOf(e.target));
    if (!walk || e.pointerType !== "mouse" || roomOf(e.relatedTarget)) return;
    forget();
    floors.leave(walk);
  });
  return forget;
}

/** Tab looks at the floor of each room it reaches. @param {HTMLElement} area @param {Floors} floors */
function followFocus(area, floors) {
  area.addEventListener("focusin", (e) => {
    const room = roomOf(e.target);
    const walk = walkOf(room);
    if (!room || !walk || isHeld(walk) || !room.matches(":focus-visible")) return;
    pick(room);
    floors.show(room, "look");
  });
  area.addEventListener("focusout", (e) => {
    const walk = walkOf(e.target);
    if (!walk || roomOf(e.relatedTarget)) return;
    // Tab went into the floor: it stays for as long as the keyboard is in it.
    if (holds(walk.panel, e.relatedTarget)) {
      if (walk.path.dataset.open) walk.path.dataset.open = "held";
    } else if (roomOf(e.target)) floors.leave(walk);
    else if (e.relatedTarget) floors.close(walk);
  });
}

/** A press holds the floor. @param {HTMLElement} area @param {Floors} floors @param {() => void} forget from followMouse */
function holdOnPress(area, floors, forget) {
  area.addEventListener("click", (e) => {
    const room = roomOf(e.target);
    const walk = walkOf(room);
    if (!room || !walk) return;
    forget();
    if (isHeld(walk) && room.getAttribute("aria-pressed") === "true") return floors.close(walk);
    pick(room);
    floors.show(room, "held");
    if (opensOver(walk)) {
      // By keyboard: into the floor, past the rest of the rooms.
      if (e.detail === 0) walk.panel.focus({ preventScroll: true });
      return;
    }
    // On a phone the panel is under the path: bring it into view when it is not.
    // Never under a mouse: the page would move and another room would be looked at.
    if (matchMedia("(hover: none)").matches) walk.panel.scrollIntoView({ block: "nearest", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  });
}

/** A press elsewhere, or Escape, puts an open floor away. @param {HTMLElement} area @param {Floors} floors */
function closeFromOutside(area, floors) {
  // Only what is on the page: a tab that is not shown keeps its floor, and Escape is not for it.
  const openWalks = () => [...area.querySelectorAll(`${PATH}[data-open]`)].filter((path) => path.getClientRects().length > 0).map(walkOf).filter((walk) => walk !== null);
  document.addEventListener("click", (e) => openWalks().filter(({ path }) => !holds(path, e.target)).forEach(floors.close));
  document.addEventListener("keydown", (e) => {
    const [walk] = e.key === "Escape" ? openWalks() : [];
    if (!walk) return;
    // The floor goes first; the page it opened over stays.
    e.stopImmediatePropagation();
    const picked = walk.path.querySelector(PICKED);
    if (walk.panel.contains(document.activeElement) && picked instanceof HTMLElement) picked.focus({ preventScroll: true });
    floors.close(walk);
  }, true);
}

/**
 * @param {{ area: HTMLElement, drawFloor: (floor: number) => string, onDraw?: () => void }} options
 *   drawFloor: the panel's markup, "" when the floor is not known;
 *   onDraw: the panel's old content is about to go, with whatever is open over it
 */
export function createWalk({ area, drawFloor, onDraw }) {
  const floors = createFloors({ drawFloor, onDraw });
  const forget = followMouse(area, floors);
  followFocus(area, floors);
  holdOnPress(area, floors, forget);
  closeFromOutside(area, floors);
}
