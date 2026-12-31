// Every floor on an open run's path, pressed one after another, against what
// the save file says happened there: HP, turns, and that everyone who stood
// there has a loaded picture or at least a name. Then how a floor opens on a
// wide page: over the deck, which stays where it is.

/** Drawn with the one before it, as one body. */
const SAME_BODY = Object.freeze({ rocket: "crusher" });
const MOST_FOES = 5;

/** @param {any} point one floor of map_point_history */
function saved(point) {
  const rooms = point.rooms ?? [];
  const foes = rooms.flatMap((room) => room.monster_ids ?? []).map((id) => String(id).split(".").pop().toLowerCase());
  const stats = point.player_stats?.[0] ?? {};
  return {
    foes: foes.filter((id) => !foes.includes(SAME_BODY[id])),
    turns: rooms.reduce((sum, room) => sum + (room.turns_taken ?? 0), 0),
    hp: stats.max_hp > 0 ? `${stats.current_hp}/${stats.max_hp}` : null,
  };
}

/** Presses the room and reads the panel, pictures loaded. @param {number} floor */
async function readFloor(floor) {
  const body = document.getElementById("run-detail-body");
  body.querySelector(`[data-floor="${floor}"]`).click();
  const panel = body.querySelector("[data-walk-panel]");
  const pictures = [...panel.querySelectorAll(".rf-scene img:not(.rf-icon)")];
  await Promise.all(pictures.map((img) => img.decode().catch(() => null)));
  return {
    where: panel.querySelector(".rf-where b")?.textContent ?? "",
    name: panel.querySelector(".rf-name")?.textContent.trim() ?? "",
    pictures: pictures.length,
    broken: pictures.filter((img) => img.naturalWidth === 0).length,
    turns: Number(panel.querySelector(".rf-facts")?.textContent.match(/Turns(\d+) turn/)?.[1] ?? 0),
    hp: panel.querySelector(".rf-health b")?.textContent ?? null,
  };
}

/** @param {import("playwright").Page} page @param {any} run the save file @returns {Promise<string[]>} what is not right, floor by floor */
export async function floorsThatDiffer(page, run) {
  const wrong = [];
  for (const [i, point] of run.map_point_history.flat().entries()) {
    const file = saved(point);
    const shown = await page.evaluate(readFloor, i + 1);
    const most = Math.min(MOST_FOES, file.foes.length);
    const faults = [
      shown.where !== `Floor ${i + 1}` && `shows ${shown.where}`,
      !shown.name && "has no name",
      shown.broken && `${shown.broken} pictures did not load`,
      shown.pictures > most && `${shown.pictures} enemies, file has ${file.foes.length}`,
      shown.pictures < most && file.foes.length && !shown.pictures && `no picture of ${[...new Set(file.foes)].join(", ")}`,
      shown.turns !== file.turns && `${shown.turns} turns, file has ${file.turns}`,
      file.hp && shown.hp !== file.hp && `HP ${shown.hp}, file has ${file.hp}`,
    ].filter(Boolean);
    if (faults.length) wrong.push(`floor ${i + 1} ${faults.join(", ")}`);
  }
  return wrong;
}

/** Where the floor stands: "closed", "covered" by something, or "open" on top of the page. */
function floorState() {
  const panel = document.querySelector("#run-detail-body [data-walk-panel]");
  const { left, right, bottom, height } = panel.getBoundingClientRect();
  if (height === 0) return "closed";
  // Looking lets the pointer through, so it is asked for as if it did not.
  const { pointerEvents } = panel.style;
  panel.style.pointerEvents = "auto";
  const isOnTop = panel.contains(document.elementFromPoint((left + right) / 2, bottom - 14));
  panel.style.pointerEvents = pointerEvents;
  return isOnTop ? "open" : "covered";
}
const deckTop = () => document.querySelector("#run-detail-body .rp-deck").getBoundingClientRect().top;

/**
 * Passing over a room shows its floor, a press holds it, and Escape, a second
 * press or a press elsewhere puts it away; the deck never moves for it.
 * Called with a floor held. @param {import("playwright").Page} page @returns {Promise<string[]>}
 */
export async function floorOpeningFaults(page) {
  const body = page.locator("#run-detail-body");
  if (await body.locator("[data-walk-panel]").evaluate((panel) => getComputedStyle(panel).position !== "absolute")) return [];
  const [room, name] = [body.locator('[data-floor="2"]'), body.locator(".v-rd-name")];
  const top = await page.evaluate(deckTop);
  const wrong = [];
  const is = async (/** @type {string} */ state, /** @type {string} */ after) => {
    const now = await page.waitForFunction(`(${floorState})() === "${state}"`, null, { timeout: 2_000 }).then(() => state, () => page.evaluate(floorState));
    if (now !== state) wrong.push(`${after}: the floor is ${now}, not ${state}`);
    if (await page.evaluate(deckTop) !== top) wrong.push(`${after}: the deck moved`);
  };
  await is("open", "after a press");
  await page.keyboard.press("Escape");
  await is("closed", "after Escape");
  if (await page.locator("#run-detail-modal").isHidden()) return [...wrong, "Escape closed the page with the floor"];
  await room.hover();
  await is("open", "passing over a room");
  await name.hover();
  await is("closed", "leaving it");
  await room.click();
  await name.hover();
  await is("open", "leaving a pressed room");
  await room.click();
  await is("closed", "after a second press");
  await room.click();
  await name.click();
  await is("closed", "after a press elsewhere");
  return wrong;
}

/** What does not fit in an open floor: words past their column, HP on two lines, cards cut off, a panel off the page. */
function floorFit() {
  const q = (/** @type {string} */ s) => document.querySelector(`#run-detail-body ${s}`);
  const [panel, text] = [q(".rf"), q(".rf-text")];
  if (!panel || !text) return ["no floor open"];
  const [box, column] = [panel.getBoundingClientRect(), text.getBoundingClientRect()];
  const edge = column.right - parseFloat(getComputedStyle(text).paddingRight) + 1;
  const past = [...text.querySelectorAll("*:not(.rb-sr)")].some((el) => el.getBoundingClientRect().width > 0 && el.getBoundingClientRect().right > edge);
  const middles = [...(q(".rf-health dd")?.children ?? [])].map((el) => el.getBoundingClientRect()).map((r) => r.top + r.height / 2);
  const cards = q(".rf-cards")?.getBoundingClientRect();
  return [
    past ? "words past their column" : "",
    middles.length > 0 && Math.max(...middles) - Math.min(...middles) > 6 ? "HP on two lines" : "",
    cards && cards.right > box.right + 1 ? "cards cut off" : "",
    box.left < 0 || box.right > innerWidth ? "off the page" : "",
  ].filter(Boolean);
}

/** Opens every floor in turn: everything in it fits, and nothing on the page moves. @param {import("playwright").Page} page */
export async function floorFitFaults(page) {
  const body = page.locator("#run-detail-body");
  const wrong = [];
  const first = body.locator("[data-floor]").first();
  /** A room that slides away under the pointer cannot be pressed. */
  const stands = async () => `${await first.evaluate((el) => Math.round(el.getBoundingClientRect().top))}, ${await page.evaluate(deckTop)}`;
  const before = await stands();
  for (const room of await body.locator("[data-floor]").all()) {
    await room.evaluate((el) => el.click());
    const now = await stands();
    const faults = [...await page.evaluate(floorFit), now === before ? "" : `the rooms or the deck moved (${before} to ${now})`].filter(Boolean);
    if (faults.length > 0) wrong.push(`floor ${await room.getAttribute("data-floor")}: ${faults.join(", ")}`);
    await room.evaluate((el) => { if (el.closest("[data-walk]")?.dataset.open) el.click(); });
  }
  return wrong;
}
