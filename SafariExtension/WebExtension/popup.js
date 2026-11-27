// The toolbar popup in Safari: one line that says whether sync is working,
// and the one button that helps when it is not. Same page and styles as the
// Chrome popup (Extension/popup.html, popup.css); only the wording differs,
// because Safari has no file switch. Text is set with textContent only.

const api = globalThis.browser ?? globalThis.chrome;
const $root = document.querySelector(".popup");
const $status = document.getElementById("status");
const $detail = document.getElementById("detail");
const $path = document.getElementById("path");
const $action = document.getElementById("action");

/** "just now", "5 min ago", "3 h ago", "2 days ago". */
function ago(at) {
  const minutes = Math.floor(Math.max(0, Date.now() - at) / 60_000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  const days = Math.floor(hours / 24);
  return `${days} day${days === 1 ? "" : "s"} ago`;
}

function show({ state, status, detail = "", path = "", button = "", onClick = null }) {
  $root.dataset.state = state;
  $status.textContent = status;
  $detail.textContent = detail;
  $detail.hidden = !detail;
  $path.textContent = path;
  $path.hidden = !path;
  $action.textContent = button;
  $action.hidden = !button;
  $action.onclick = onClick;
}

function send(type) {
  return api.runtime.sendMessage({ type }).catch(() => null);
}

const openSpireVault = () => { void send("open-app"); window.close(); };

async function render() {
  const info = await send("status");
  if (!info || !info.ok) {
    show({ state: "off", status: "Not ready yet", detail: "Close this and open it again in a moment." });
    return;
  }
  if (!info.fileAccess) {
    show({
      state: "off",
      status: "Can’t read your save folder",
      detail: "Open the SpireVault Sync app once; it says what to fix.",
      button: "Open SpireVault Sync",
      onClick: () => { void send("open-settings"); window.close(); },
    });
    return;
  }
  if (info.folderState === "missing") {
    show({
      state: "off",
      status: "No save folder yet",
      detail: "Play a run of Slay the Spire 2 on this Mac, and it shows up in SpireVault by itself.",
      button: "Open SpireVault",
      onClick: openSpireVault,
    });
    return;
  }
  const last = info.lastSync;
  const hasSynced = last && Number.isFinite(last.at) && Number.isFinite(last.runFiles);
  show({
    state: "on",
    status: hasSynced ? `Synced ${ago(last.at)}` : "Ready",
    detail: hasSynced
      ? `${last.runFiles} run${last.runFiles === 1 ? "" : "s"} in your save folder. New runs show up in SpireVault by themselves.`
      : "Open SpireVault and your runs show up by themselves.",
    path: hasSynced && typeof last.folder === "string" ? last.folder : "",
    button: "Open SpireVault",
    onClick: openSpireVault,
  });
}

void render();
