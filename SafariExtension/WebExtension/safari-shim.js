// SpireVault Sync for Safari: runs just before content.js, in the same
// content-script world.
//
// content.js is the Chrome extension's bridge, shared as it is. It awaits the
// promise chrome.runtime.sendMessage returns. Safari's chrome.* calls in a
// content script do not always hand back the reply that way (Apple Developer
// Forums 743785: the awaited result is undefined), while browser.* does. So
// here chrome.runtime.sendMessage becomes browser.runtime.sendMessage. Nothing
// else changes; the bridge's own checks are untouched.
(() => {
  "use strict";
  if (typeof browser === "undefined" || typeof chrome === "undefined") return;
  if (!browser.runtime || !chrome.runtime || chrome.runtime.sendMessage === browser.runtime.sendMessage) return;
  const send = browser.runtime.sendMessage.bind(browser.runtime);
  const promised = (message) => send(message);
  try {
    Object.defineProperty(chrome.runtime, "sendMessage", { value: promised, configurable: true, writable: true });
  } catch {
    // chrome.runtime is sealed here: point the chrome name itself at a copy whose sendMessage promises.
  }
  if (chrome.runtime.sendMessage === promised) return;
  const runtime = new Proxy(chrome.runtime, {
    get: (target, key) => (key === "sendMessage" ? promised : Reflect.get(target, key)),
  });
  const wrapped = new Proxy(chrome, {
    get: (target, key) => (key === "runtime" ? runtime : Reflect.get(target, key)),
  });
  try {
    Object.defineProperty(globalThis, "chrome", { value: wrapped, configurable: true, writable: true });
  } catch {
    // Neither could be replaced; content.js then works as well as Safari's chrome.* allows.
  }
})();
