// The SpireVault iPhone app.
//
// The app shows this same web app in a WKWebView. Before the page loads it
// sets `window.__VAULT_IOS__ = true` and opens one message channel,
// `window.webkit.messageHandlers.spirevault`, that answers: postMessage()
// returns a Promise with the app's reply (WKScriptMessageHandlerWithReply).
//
// What the page asks for (the app's side is iOSApp/SpireVault/Bridge.swift):
//   push-enable  {branch, looking}  → {ok, deviceId?, message?}  ask permission, register with Apple and the Worker
//   push-disable                    → {ok, pushOn?}              forget this phone (other devices keep their pings)
//   push-device                     → {deviceId}                 this phone's id in the Devices list, or ""
//   auth         {steamid, persona, avatar, session}             the session, so the app can answer pings' buttons
//   signout                                                       the player signed out: the app forgets the session
//   share        {text, url?}       → {ok}                       the iOS share sheet, when the web view has no navigator.share
//   copy-image   {png: base64}      → {ok}                       the share card's Copy image, when the web view refuses the clipboard
//
// Everywhere else (a browser, the Mac and Windows apps) these return null and
// the page goes its usual way.

/** True inside the SpireVault iPhone app. */
export function isNativeApp() {
  return typeof window !== "undefined" && window.__VAULT_IOS__ === true && Boolean(window.webkit?.messageHandlers?.spirevault);
}

/**
 * Ask the app something and wait for its answer.
 * @param {string} kind
 * @param {Record<string, unknown>} [payload]
 * @returns {Promise<Record<string, any> | null>} null outside the app, or when the app could not answer
 */
export async function askApp(kind, payload = {}) {
  if (!isNativeApp()) return null;
  try {
    const reply = await window.webkit.messageHandlers.spirevault.postMessage({ kind, ...payload });
    return reply && typeof reply === "object" ? reply : null;
  } catch (err) {
    console.warn(`[native-app] ${kind} failed`, err);
    return null;
  }
}
