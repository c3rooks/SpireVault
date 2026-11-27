// web_bridge.rs
// ─────────────────────────────────────────────────────────────────────────────
// The JavaScript that joins the page (app.spirevault.app) to this app.
//
// • `init_script` runs at the start of every page load in both windows
//   (registered as a plugin init script; a one-off `eval` at setup ran before
//   the page had loaded and was gone once it had). It sets the desktop flags
//   and gives the page the `window.webkit.messageHandlers.vaultHost` bridge
//   the Mac app provides, routed to the `vault_host_message` command, so
//   script.js needs no change.
// • `ingest_runs_js` hands runs to `window.SpireVault.ingestDesktopRuns`.
//   Until script.js has finished loading, `SpireVault` is a stub whose
//   ingest drops what it is given, so the call waits for the real one.
//
// All of it acts only on PAGE_ORIGIN: the main window also passes through
// Steam's sign-in pages, which must get neither the bridge nor the runs.
// ─────────────────────────────────────────────────────────────────────────────

/// The page this app is for; the same origin as capabilities/remote.json.
const PAGE_ORIGIN: &str = "https://app.spirevault.app";

/// How long a hand-off waits for the page's bridge: 120 tries, 500 ms apart.
const DELIVERY_TRIES: u32 = 120;
const DELIVERY_EVERY_MS: u32 = 500;

const INIT_SCRIPT: &str = r#"
(function () {
  if (window.location.origin !== '__VAULT_PAGE_ORIGIN__') return;
  if (window.__VAULT_TAURI_SHIM__) return;
  window.__VAULT_TAURI_SHIM__ = true;
  window.__VAULT_DESKTOP__ = true;
  window.__VAULT_DESKTOP_PLATFORM__ = 'windows';
  window.__VAULT_DESKTOP_VERSION__ = '__VAULT_VERSION__';
  if (/[?&]overlay=1(&|$)/.test(window.location.search)) window.__VAULT_OVERLAY__ = true;

  // Tauri 2 puts invoke under __TAURI__.core (withGlobalTauri) and always
  // under __TAURI_INTERNALS__; Tauri 1's __TAURI__.invoke is gone.
  function postToHost(msg) {
    var tauri = window.__TAURI__;
    var internals = window.__TAURI_INTERNALS__;
    var invoke = (tauri && tauri.core && tauri.core.invoke) || (internals && internals.invoke);
    if (typeof invoke !== 'function') {
      console.warn('[VaultBridge] no Tauri invoke for', msg);
      return;
    }
    Promise.resolve(invoke('vault_host_message', { msg: msg })).catch(function (e) {
      console.warn('[VaultBridge] invoke failed', e, msg);
    });
  }

  // Replicate the Mac app's message-handler bridge so script.js needs no changes.
  window.webkit = window.webkit || {};
  window.webkit.messageHandlers = window.webkit.messageHandlers || {};
  window.webkit.messageHandlers.vaultHost = { postMessage: postToHost };

  // SpireVault.seedSession — called from auth.html after Steam OpenID to
  // seat the session natively, as on the Mac app.
  window.__patchSpireVaultSeedSession = function () {
    if (!window.SpireVault || window.SpireVault.__tauriPatched) return;
    var orig = window.SpireVault;
    window.SpireVault = Object.assign({}, orig, {
      __tauriPatched: true,
      seedSession: function (payload) {
        postToHost({ kind: 'auth', payload: payload });
        return orig.seedSession ? orig.seedSession(payload) : false;
      }
    });
  };
  window.__patchSpireVaultSeedSession();
  document.addEventListener('DOMContentLoaded', window.__patchSpireVaultSeedSession);
  window.addEventListener('load', window.__patchSpireVaultSeedSession);
})();
"#;

/// The script every page load gets, before the page's own scripts.
pub fn init_script(version: &str) -> String {
    INIT_SCRIPT
        .replace("__VAULT_PAGE_ORIGIN__", PAGE_ORIGIN)
        .replace("__VAULT_VERSION__", &js_string_body(version))
}

/// JavaScript that hands `runs_json` (a JSON array of run records) to
/// `window.SpireVault.ingestDesktopRuns` once the page's bridge is ready.
/// On any other page the runs are not even evaluated.
pub fn ingest_runs_js(runs_json: &str) -> String {
    format!(
        "if(window.location.origin==='{PAGE_ORIGIN}'){{\
         (function(runs){{var tries=0;(function deliver(){{\
         var sv=window.SpireVault;\
         if(sv&&!sv.__isStub&&typeof sv.ingestDesktopRuns==='function'){{\
         try{{sv.ingestDesktopRuns(runs)}}catch(e){{console.warn('[VaultBridge] ingest failed',e)}}return}}\
         if(++tries<={DELIVERY_TRIES})setTimeout(deliver,{DELIVERY_EVERY_MS})}})()}})({runs_json})}}"
    )
}

/// JavaScript that calls `window.SpireVault.<method>(payload)` if the page is
/// this app's and has it, and does nothing otherwise.
pub fn call_if_present_js(method: &str, payload_json: &str) -> String {
    format!(
        "if(window.location.origin==='{PAGE_ORIGIN}'&&window.SpireVault\
         &&typeof window.SpireVault.{method}==='function'){{\
         try{{window.SpireVault.{method}({payload_json})}}catch(e){{}}}}"
    )
}

/// `text` made safe to sit between single quotes in JavaScript.
fn js_string_body(text: &str) -> String {
    text.chars()
        .filter(|c| c.is_ascii_alphanumeric() || matches!(c, '.' | '-' | '+' | '_'))
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_init_script_carries_the_version_and_the_tauri_2_invoke() {
        let script = init_script("0.9.12");
        assert!(script.contains("window.__VAULT_DESKTOP_VERSION__ = '0.9.12';"));
        assert!(script.contains("tauri.core.invoke"));
        assert!(!script.contains("__VAULT_VERSION__"));
        assert!(script.contains("window.location.origin !== 'https://app.spirevault.app'"));
    }

    #[test]
    fn a_version_cannot_break_out_of_its_string() {
        assert!(init_script("1'; alert(1); '").contains("'1alert1'"));
    }

    #[test]
    fn the_ingest_call_waits_for_the_real_bridge_and_passes_the_runs() {
        let js = ingest_runs_js(r#"[{"id":"sts2-1"}]"#);
        assert!(js.contains("!sv.__isStub"));
        assert!(js.ends_with(r#"})([{"id":"sts2-1"}])}"#));
    }

    #[test]
    fn nothing_is_handed_to_a_page_that_is_not_the_apps() {
        let guard = "if(window.location.origin==='https://app.spirevault.app')";
        assert!(
            ingest_runs_js("[]").starts_with(guard),
            "runs are not even evaluated elsewhere"
        );
        assert!(call_if_present_js("ingestLiveSnapshot", "{}")
            .contains("window.location.origin==='https://app.spirevault.app'&&"));
        assert!(
            init_script("1").contains("window.location.origin !== 'https://app.spirevault.app'")
        );
    }
}
