// "Your runs" at the top of Settings: how runs reach SpireVault on this
// device, and setting that up from here, one step at a time, each step
// ticking itself off as the browser reports it done.
//
//   cardModel()  what to show, from the bridge's state and the device: pure,
//                checked in Node by scripts/verify-sync-settings.mjs
//   render()     builds the card with DOM calls and textContent; nothing from
//                the extension or the save folder is ever written as HTML
//
// lib/sync-bridge.js gathers the state and calls render(); the paint for
// both looks is in lib/sync-settings.css.

import { isSupportedBrowser, isSafariDesktop, agoLabel, runsLabel } from "./sync-bridge-core.js?v=2";

const STYLESHEET = "/lib/sync-settings.css?v=1";
const PRIVACY_URL = "https://spirevault.app/sync-privacy";
const SWITCH_NAME = "Allow access to file URLs";
const SVG_NS = "http://www.w3.org/2000/svg";

/** Where the saves live, as a player would type it, per system. */
const FOLDER_HINT = Object.freeze({
  mac: "~/Library/Application Support/SlayTheSpire2",
  win: "%APPDATA%\\SlayTheSpire2",
  linux: "~/.local/share/SlayTheSpire2",
});

/**
 * Which way runs can reach SpireVault here.
 * @param {{ userAgent?: string, userAgentData?: any, maxTouchPoints?: number }} nav
 * @param {{ isDesktopHost?: boolean }} [options]
 * @returns {"desktop-app" | "chromium" | "safari-mac" | "safari-old" | "firefox" | "ios" | "android" | "other"}
 */
export function platformFor(nav, { isDesktopHost = false } = {}) {
  if (isDesktopHost) return "desktop-app";
  const ua = String(nav?.userAgent || "");
  // iPadOS asks for the desktop site, so it looks like a Mac with a touch screen.
  if (/iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && Number(nav?.maxTouchPoints) > 1)) return "ios";
  if (/Android/i.test(ua)) return "android";
  if (/Firefox\/|FxiOS/i.test(ua)) return "firefox";
  if (/Macintosh/.test(ua) && /Safari\//.test(ua) && !/Chrome\/|Chromium\/|Edg\//.test(ua)) return isSafariDesktop(nav) ? "safari-mac" : "safari-old";
  if (isSupportedBrowser(nav)) return "chromium";
  return "other";
}

/** "Chrome", "Edge", "Safari", or the generic word for Brave, Arc and Opera. */
export function browserName(nav) {
  if (isSafariDesktop(nav)) return "Safari";
  const ua = String(nav?.userAgent || "");
  const brands = (nav?.userAgentData?.brands || []).map((b) => String(b?.brand || ""));
  if (/\bEdg\//.test(ua) || brands.some((b) => /Microsoft Edge/i.test(b))) return "Edge";
  if (brands.some((b) => /Brave|Opera/i.test(b)) || /OPR\//.test(ua)) return "your browser";
  return "Chrome";
}

/**
 * What the card shows. Tones follow their meaning everywhere in the app:
 * ok (on), checking, warn (one thing for the player to do), off.
 * @param {{
 *   platform: ReturnType<typeof platformFor>, phase: string, browser?: string, storeUrl?: string, store?: string,
 *   lastOkAt?: number, runCount?: number, profiles?: number, os?: string, isSignedIn?: boolean,
 *   hasLive?: boolean, isLiveOn?: boolean, now?: number,
 * }} input
 */
export function cardModel(input) {
  const { platform, phase, browser = "Chrome", storeUrl = "", store = "chrome", lastOkAt = 0, runCount = 0, profiles = 0,
    os = "", isSignedIn = false, hasLive = false, isLiveOn = true, now = Date.now() } = input;
  const base = { title: "Your runs, by themselves", foot: "privacy" };

  // Connected looks the same in every browser that runs SpireVault Sync.
  if ((platform === "chromium" || platform === "safari-mac") && phase === "connected") {
    return {
      ...base, view: "connected", tone: "ok", chip: "On",
      lead: `Synced ${agoLabel(lastOkAt, now)} · ${runsLabel(runCount)}. A finished run shows up here about a minute later.`,
      details: [
        { key: "folder", label: "Save folder", value: "Found by itself", foot: profiles > 1 ? `${profiles} save profiles, all read` : "Read straight from the game" },
        { key: "often", label: "New runs", value: "Every minute", foot: "While a SpireVault tab is open" },
        hasLive
          ? { key: "live", label: "The run you're on", value: isLiveOn ? "Shown live" : "Hidden", foot: "At the top of Overview while you play", toggle: isLiveOn }
          : { key: "live", label: "The run you're on", value: "Next update", foot: platform === "safari-mac" ? "Comes with the next SpireVault Sync for Mac" : `${browser === "your browser" ? "Your browser" : browser} updates SpireVault Sync by itself` },
      ],
      actions: ["sync-now"],
    };
  }

  if (platform === "chromium" || platform === "safari-mac") {
    const steps = platform === "safari-mac" ? safariSteps(phase, { storeUrl }) : chromiumSteps(phase, { browser, storeUrl, store, os });
    const chip = {
      reading: ["checking", "Reading your saves…"],
      "needs-switch": platform === "safari-mac" ? ["warn", "Needs a look"] : ["warn", "One step left"],
      "no-folder": ["warn", "Can't find your saves"],
      "no-account": ["warn", "Another Steam account"],
      paused: ["off", "Paused"],
    }[phase] || ["off", "Off"];
    return {
      ...base, view: "steps", tone: chip[0], chip: chip[1],
      lead: phase === "paused"
        ? "Auto-sync is off because you cleared your runs from this browser. Your save files were not touched."
        : platform === "safari-mac"
          ? "In Safari, SpireVault Sync is a small free Mac app. Set it up once: finished runs show up here by themselves."
          : "Add SpireVault Sync once: finished runs show up here by themselves, and so does the run you're on.",
      steps,
    };
  }

  if (platform === "safari-old") {
    return {
      ...base, view: "note", tone: "off", chip: "Needs Safari 18.4",
      lead: "SpireVault Sync for Safari needs Safari 18.4 or later. Update macOS to get it, or use Chrome, Edge or the Mac app, where runs show up by themselves.",
      note: "Until then, press Refresh after a run and pick your save folder.",
      action: { kind: "refresh", label: "Refresh now" },
      foot: "",
    };
  }

  if (platform === "desktop-app") {
    return {
      ...base, view: "note", tone: "ok", chip: "On",
      lead: "This app reads your Slay the Spire 2 save folder by itself. Nothing to set up.",
      note: runCount ? `${runsLabel(runCount)} loaded from your saves.` : "Your runs load as soon as the game has saved one.",
      foot: "",
    };
  }

  if (platform === "ios" || platform === "android") {
    return {
      ...base, view: "note", tone: isSignedIn ? "ok" : "off", chip: isSignedIn ? "On" : "Off",
      lead: isSignedIn
        ? "On a phone your runs come from your Steam copy: whatever your computer reads shows up here too."
        : "On a phone your runs come from your Steam copy. Sign in with Steam here and on your computer.",
      note: isSignedIn ? (runCount ? `${runsLabel(runCount)} from your Steam copy.` : "No runs in your Steam copy yet.") : "",
      action: isSignedIn ? null : { kind: "sign-in", label: "Sign in with Steam" },
      foot: "",
    };
  }

  // Firefox and anything else: no extension yet, so say what does work.
  return {
    ...base, view: "note", tone: "off", chip: "Not here yet",
    lead: platform === "firefox"
      ? "Firefox can't run SpireVault Sync yet. In Chrome, Edge or Safari, or in the Mac and Windows apps, runs show up by themselves."
      : "This browser can't run SpireVault Sync. In Chrome, Edge or Safari, or in the Mac and Windows apps, runs show up by themselves.",
    note: "Here, press Refresh after a run and pick your save folder.",
    action: { kind: "refresh", label: "Refresh now" },
    foot: "",
  };
}

/** The three steps in Chrome, Edge, Brave, Arc and Opera, for one bridge phase. */
function chromiumSteps(phase, { browser, storeUrl, store, os }) {
  const isAdded = !["absent", "unknown", "probing", "unsupported"].includes(phase);
  const canRead = isAdded && phase !== "needs-switch";
  const doneText = {
    reading: "Reading your saves…",
    "no-folder": "We couldn't find your saves on this computer. Paste the folder path:",
    "no-account": "The game is here, but it has no saves for the Steam account you're signed in with. Sign in with the account you play on.",
    paused: "Turn it back on and your runs load again.",
  }[phase] || "Your runs load, and stay up to date after every game.";
  return [
    {
      key: "install", state: isAdded ? "done" : "now", title: "Add SpireVault Sync",
      text: isAdded ? "Added."
        : store === "edge" ? "Free in Microsoft Edge Add-ons. One click; you come straight back here."
          : `Free in the Chrome Web Store. ${browser === "Chrome" ? "One click" : "One click, and it works in " + browser}; you come straight back here.`,
      action: isAdded || !storeUrl ? null : {
        kind: "link",
        label: store === "edge" ? "Get it for Edge" : browser === "Chrome" ? "Add to Chrome" : "Get it from the Chrome Web Store",
        href: storeUrl,
      },
    },
    {
      key: "allow", state: !isAdded ? "todo" : canRead ? "done" : "now", title: "Flip one switch",
      text: canRead ? "Done." : `Turn on ${SWITCH_NAME}. We open the page for you, and you come straight back.`,
      action: isAdded && !canRead ? { kind: "open-switch", label: "Open the switch" } : null,
      showSwitch: !canRead,
    },
    {
      key: "done", state: canRead ? (phase === "connected" ? "done" : "now") : "todo", title: "That's it",
      text: doneText,
      folderForm: phase === "no-folder" ? { placeholder: FOLDER_HINT[os] || FOLDER_HINT.win } : null,
      action: phase === "paused" ? { kind: "resume", label: "Turn auto-sync back on" } : null,
    },
  ];
}

/**
 * The three steps in Safari 18.4+ on a Mac. The extension comes in a Mac app;
 * Safari runs it on SpireVault only once the player allows it there, and
 * until then the page cannot tell it is installed (phase "absent"). It reads
 * only the game's own folder, so there is no folder to paste.
 */
function safariSteps(phase, { storeUrl }) {
  const isAllowed = !["absent", "unknown", "probing", "unsupported"].includes(phase);
  const isBroken = phase === "needs-switch";
  const doneText = {
    reading: "Reading your saves…",
    "no-folder": "There are no Slay the Spire 2 saves on this Mac yet. Play a run and it shows up here by itself.",
    "no-account": "The game is here, but it has no saves for the Steam account you're signed in with. Sign in with the account you play on.",
    paused: "Turn it back on and your runs load again.",
  }[phase] || "Your runs load, and stay up to date after every game.";
  return [
    {
      key: "install", state: isAllowed ? "done" : "now", title: "Get SpireVault Sync for Mac",
      text: isAllowed ? "Added." : "A free Mac app. Download it, open it once, and turn on SpireVault Sync in Safari Settings, Extensions. Already have it? Click SpireVault Sync in Safari's toolbar and choose Always Allow on This Website.",
      action: isAllowed || !storeUrl ? null : { kind: "link", label: "Get SpireVault Sync for Mac", href: storeUrl },
    },
    {
      key: "allow", state: !isAllowed ? "todo" : isBroken ? "now" : "done", title: "Allow it on SpireVault",
      text: isBroken
        ? "SpireVault Sync can't read your save folder. Open the SpireVault Sync app; it says what to fix."
        : isAllowed ? "Done." : "In Safari's toolbar, click SpireVault Sync, then Always Allow on This Website.",
      action: isBroken ? { kind: "open-switch", label: "Open SpireVault Sync" } : null,
    },
    {
      key: "done", state: isAllowed && !isBroken ? (phase === "connected" ? "done" : "now") : "todo", title: "That's it",
      text: doneText,
      action: phase === "paused" ? { kind: "resume", label: "Turn auto-sync back on" } : null,
    },
  ];
}

// ---- DOM ------------------------------------------------------------------------

function el(tag, { className = "", text = "", attrs = {} } = {}, children = []) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  for (const [name, value] of Object.entries(attrs)) node.setAttribute(name, value);
  for (const child of children) if (child) node.append(child);
  return node;
}

function icon(paths, size = 14) {
  const svg = document.createElementNS(SVG_NS, "svg");
  for (const [name, value] of Object.entries({ width: String(size), height: String(size), viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", "stroke-width": "2.2", "stroke-linecap": "round", "stroke-linejoin": "round", "aria-hidden": "true" })) svg.setAttribute(name, value);
  for (const d of paths) {
    const path = document.createElementNS(SVG_NS, "path");
    path.setAttribute("d", d);
    svg.append(path);
  }
  return svg;
}
const CHECK = ["M5 12.5l4.5 4.5L19 7.5"];
const SYNC = ["M21 12a9 9 0 0 1-15.5 6.2", "M3 12a9 9 0 0 1 15.5-6.2", "M18.5 2v4h-4", "M5.5 22v-4h4"];

function addStylesheet() {
  if (document.querySelector("link[data-sset-styles]")) return;
  const link = el("link", { attrs: { rel: "stylesheet", href: STYLESHEET, "data-sset-styles": "" } });
  document.head.append(link);
}

/** A small copy of the switch the player looks for on the browser's extension page. */
function switchPicture() {
  return el("div", { className: "sset-switch", attrs: { "aria-hidden": "true" } }, [
    el("span", { className: "sset-switch-label", text: SWITCH_NAME }),
    el("span", { className: "sset-switch-toggle" }, [el("i")]),
  ]);
}

function actionNode(action, actions, { isPrimary = true } = {}) {
  if (!action) return null;
  const cls = isPrimary ? "btn-primary sset-btn" : "btn-ghost sset-btn";
  if (action.kind === "link") {
    return el("a", { className: cls, text: action.label, attrs: { href: action.href, target: "_blank", rel: "noopener", "data-focus-key": `action:${action.kind}` } });
  }
  // Signing in and Refresh are the app's own buttons: its click handlers pick them up.
  const appAction = { "sign-in": "signin-cta", refresh: "reload-saves" }[action.kind];
  const button = el("button", { className: cls, attrs: { type: "button", "data-focus-key": `action:${action.kind}`, ...(appAction ? { "data-action": appAction } : {}) } }, [el("span", { text: action.label })]);
  if (!appAction) button.addEventListener("click", () => actions[action.kind]?.());
  return button;
}

function folderForm(form, actions) {
  const input = el("input", { className: "sset-input", attrs: { type: "text", name: "save-folder", autocomplete: "off", spellcheck: "false", placeholder: form.placeholder, "aria-label": "Your Slay the Spire 2 save folder", "data-focus-key": "folder-input" } });
  const submit = el("button", { className: "btn-ghost sset-btn", text: "Use this folder", attrs: { type: "submit", "data-focus-key": "folder-submit" } });
  const error = el("p", { className: "sset-error", attrs: { role: "alert" } });
  const node = el("form", { className: "sset-folder" }, [input, submit, error]);
  node.addEventListener("submit", async (event) => {
    event.preventDefault();
    const path = input.value.trim();
    if (!path) return;
    submit.setAttribute("disabled", "");
    const result = await actions["set-folder"]?.(path);
    submit.removeAttribute("disabled");
    error.textContent = result?.ok ? "" : result?.reason === "bad-path"
      ? "That isn't a SlayTheSpire2 folder. Paste the path that ends in SlayTheSpire2."
      : "No Slay the Spire 2 saves found there. Check the path and try again.";
  });
  return node;
}

function stepsNode(model, actions) {
  const items = model.steps.map((step, index) => el("li", { className: "sset-step", attrs: { "data-state": step.state, "data-step": step.key } }, [
    el("span", { className: "sset-step-mark", attrs: { "aria-hidden": "true" } }, [step.state === "done" ? icon(CHECK, 16) : document.createTextNode(String(index + 1))]),
    el("div", { className: "sset-step-body" }, [
      el("h4", { className: "sset-step-title", text: step.title }),
      el("p", { className: "sset-step-text", text: step.text }),
      step.showSwitch ? switchPicture() : null,
      step.folderForm ? folderForm(step.folderForm, actions) : null,
      step.state === "now" ? actionNode(step.action, actions) : null,
    ]),
  ]));
  return el("ol", { className: "sset-steps", attrs: { "aria-label": "Setup steps" } }, items);
}

function detailsNode(model, actions) {
  return el("div", { className: "settings-status-row sset-details" }, model.details.map((d) => {
    const cell = el("div", { className: `settings-status-cell sset-detail${d.toggle === undefined ? "" : " sset-detail--toggle"}`, attrs: { "data-detail": d.key } }, [
      el("span", { className: "settings-stat-label", text: d.label }),
      el("span", { className: "settings-stat-value", text: d.value }),
      el("span", { className: "settings-stat-foot", text: d.foot }),
    ]);
    if (d.toggle !== undefined) {
      const toggle = el("input", { className: "settings-toggle sset-toggle", attrs: { type: "checkbox", "aria-label": "Show the run you're on at the top of Overview", "data-focus-key": "live-toggle" } });
      toggle.checked = Boolean(d.toggle);
      toggle.addEventListener("change", () => actions["set-live"]?.(toggle.checked));
      cell.append(toggle);
    }
    return cell;
  }));
}

/**
 * Fills `root` (the card's <section>) from a cardModel().
 * @param {HTMLElement} root
 * @param {ReturnType<typeof cardModel>} model
 * @param {Record<string, Function>} actions open-switch, set-folder, resume, sync-now, set-live
 */
export function render(root, model, actions) {
  addStylesheet();
  // Drawn again every few seconds and on every change: only when what it
  // says is different, and keeping the player's focus and half-typed path.
  const said = JSON.stringify(model);
  if (lastSaid.get(root) === said && root.firstChild) return;
  lastSaid.set(root, said);
  const active = root.contains(document.activeElement) ? /** @type {HTMLElement} */ (document.activeElement) : null;
  const focusKey = active?.dataset?.focusKey || "";
  const typed = /** @type {HTMLInputElement | null} */ (root.querySelector(".sset-folder input"))?.value || "";
  root.dataset.tone = model.tone;
  root.dataset.view = model.view;
  const chip = el("span", { className: "sset-chip", attrs: { "data-tone": model.tone, role: "status" } }, [el("i", { attrs: { "aria-hidden": "true" } }), document.createTextNode(model.chip)]);
  const head = el("header", { className: "settings-card-head sset-head" }, [
    el("h3", { text: model.title, attrs: { id: "settings-sync-title" } }),
    el("p", { className: "settings-card-sub sset-lead", text: model.lead }),
    chip,
  ]);
  const body = [];
  if (model.view === "steps") body.push(stepsNode(model, actions));
  if (model.view === "connected") body.push(detailsNode(model, actions));
  if (model.view === "note" && model.note) body.push(el("p", { className: "sset-note", text: model.note }));
  if (model.view === "note" && model.action) body.push(el("div", { className: "settings-action-row" }, [actionNode(model.action, actions)]));
  const footBits = [];
  if (model.actions?.includes("sync-now")) {
    const now = el("button", { className: "btn-ghost sm sset-btn", attrs: { type: "button", "data-focus-key": "sync-now" } }, [icon(SYNC), el("span", { text: "Sync now" })]);
    now.addEventListener("click", () => actions["sync-now"]?.());
    footBits.push(now);
  }
  if (model.foot === "privacy") {
    footBits.push(el("p", { className: "sset-foot-text" }, [
      document.createTextNode("Reads your Slay the Spire 2 save folder and never changes a file. "),
      el("a", { text: "What it reads", attrs: { href: PRIVACY_URL, target: "_blank", rel: "noopener", "data-focus-key": "privacy" } }),
    ]));
  }
  if (footBits.length) body.push(el("footer", { className: "sset-foot" }, footBits));
  root.replaceChildren(head, ...body);
  const input = /** @type {HTMLInputElement | null} */ (root.querySelector(".sset-folder input"));
  if (input && typed) input.value = typed;
  if (focusKey) /** @type {HTMLElement | null} */ (root.querySelector(`[data-focus-key="${CSS.escape(focusKey)}"]`))?.focus({ preventScroll: true });
}

/** What each card last showed, so an unchanged card is not drawn again. */
const lastSaid = new WeakMap();
