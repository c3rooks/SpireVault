# SpireVault Sync for Safari: decisions, and what the page needs

*2026-11-27. Code in `SafariExtension/`; how to build, test and ship is in `SafariExtension/README.md`.*

## Why a Mac app

Safari web extensions cannot open `file://` URLs: Safari ignores file permissions in the manifest, and Apple has said so on its developer forums. So the extension's JavaScript cannot read the save folder the way the Chrome extension does. A Safari web extension always ships inside a Mac app, and that app's extension has a native half (Swift) that the JavaScript can message. The native half does the reading.

## Decision 1: folder access is a read-only sandbox exception, not a folder picker

**Chosen:** the extension's sandbox gets one read-only exception, `~/Library/Application Support/SlayTheSpire2/` (`com.apple.security.temporary-exception.files.home-relative-path.read-only`). No folder picker.

**Why not the picker with a security-scoped bookmark in an App Group** (the brief's preferred option): a bookmark created by the app cannot be opened by its extension. Apple's DTS engineers say an app-scoped, security-scoped bookmark is valid only in the app that created it, and developers report exactly that failure when they share one through an App Group (error 259 in the extension; an unscoped bookmark works until the next restart, then fails). Apple's suggested ways round it do not fit: passing the URL between two running processes needs the app open whenever Safari syncs, and document-scoped bookmarks are for files inside documents, not a folder. Source: Apple Developer Forums thread 66259, "Share security scoped bookmark in app group?".

**What it gives players:** the shortest setup of any browser: open the app once, turn the extension on in Safari, allow it on SpireVault. Chrome also needs the "Allow access to file URLs" switch; Safari needs nothing like it.

**What it costs:** Mac App Store review generally rejects temporary exceptions. That is acceptable because of decision 2.

**Safety:** two locks, both read-only. The sandbox lets the extension see that one folder and nothing else. Inside it, SaveReader's rules (`SaveFolderPolicy.swift`) allow listing folders and reading only `steam/<17-digit Steam ID>/…/*.run` and `current_run.save` / `current_run_mp.save`, at most 2 MB each. Links that lead out of the folder are refused. It never writes.

## Decision 2: distribute with Developer ID, not the Mac App Store

**Recommended:** a Developer ID-signed, notarized app in a `.dmg` on spirevault.app. Safari 18.4 and later loads such extensions without "Allow unsigned extensions"; the app has to be opened once before Safari lists the extension.

| | Developer ID (recommended) | Mac App Store |
|---|---|---|
| Folder access | The read-only exception: no picker | Exception likely rejected; there is no working picker design (decision 1) |
| Ship time | Minutes (notarization) | Days per review, every update |
| Setup | Download, drag to Applications, open, turn on, allow | Get, open, turn on, allow |
| Updates | A new `.dmg` (no auto-update yet) | Automatic |
| Trust signal | Notarized by Apple; Gatekeeper opens it without warnings | Store listing |
| Needs | Developer ID Application certificate, a notary profile (both yours to make) | App Store Connect record, review, privacy label |

The App Store becomes worth it only if auto-updates matter more than the setup step, and only with a different reading design. Revisit if players ask.

`SafariExtension/scripts/release.sh` builds, signs, notarizes and staples the app and the `.dmg`. Corey runs it; it never sees his Apple ID or password.

## What the page needs (Web/, owned by the "SpireVault Sync extension" session)

The extension speaks the page protocol byte for byte like the Chrome extension: same `content.js`, same request types, same `PROTOCOL = 1`, same reply shapes. Differences the page should know:

- `status` always says `os: "mac"`. `fileAccess` is false only when the app's native half does not answer or is refused the folder (a broken install), never because a switch is off.
- `open-settings` opens the SpireVault Sync app window (it explains what is wrong), not a browser settings page.
- `set-folder` cannot point anywhere else: the extension reads only the one folder. A pasted path elsewhere answers `no-save-folder`.
- When the extension is installed but not yet allowed on app.spirevault.app, Safari does not run `content.js` at all, so the page sees it as **absent**.

Changes, in order of need:

1. **`Web/lib/sync-bridge-core.js`, `isSupportedBrowser(nav)`** returns false for Safari today, so the bridge never starts there. Add desktop Safari 18.4+:

   ```js
   /** Safari on a Mac, 18.4 or later, where SpireVault Sync for Safari runs. An iPad asking
    *  for the desktop site also says "Macintosh"; its touch points give it away. */
   export function isSafariDesktop(nav) {
     const ua = String(nav?.userAgent || "");
     if (!/Macintosh/.test(ua) || /Chrome\/|Chromium\/|Edg\/|Firefox\/|FxiOS|CriOS/.test(ua)) return false;
     if (Number(nav?.maxTouchPoints) > 1) return false;
     const m = /Version\/(\d+)(?:\.(\d+))?.*Safari\//.exec(ua);
     return Boolean(m) && (Number(m[1]) > 18 || (Number(m[1]) === 18 && Number(m[2] || 0) >= 4));
   }
   ```

   and `if (isSafariDesktop(nav)) return true;` at the top of `isSupportedBrowser`. Its doc comment and the comment in `sync-bridge.js` start() ("Phones, Safari, Firefox…") change with it. Safari 26 says `Version/26.2 Safari/605.1.15`.

2. **`storeFor(nav)`** returns `"safari"` for desktop Safari.

3. **`Web/lib/sync-bridge.js`, `STORE_URLS`** gets `safari: "<download page>"` (for example `https://spirevault.app/safari`, a page with the `.dmg`). Two lines below it:
   - `storeUrl: STORE_URLS[store] || STORE_URLS.chrome` must not fall back to the Chrome store for Safari: use `STORE_URLS[store] || (store === "safari" ? "" : STORE_URLS.chrome)`.
   - `storeName` needs a Safari value; the card says "Free in the {storeName}", so either a name that reads well there or a Safari-specific sentence (below).

4. **Setup card text (`Web/lib/sync-bridge-view.js`)**, Safari only:
   - Step 1 (install): "A free Mac app. Download it, open it once, and turn on SpireVault Sync in Safari Settings → Extensions." Button: "Get SpireVault Sync for Mac". When the phase is `absent` it should also say: "Already have it? Click the SpireVault Sync button in Safari's toolbar and choose Always Allow on This Website." (that is the most likely reason for `absent` once installed).
   - Step 2 ("Flip one switch") is about Chrome's file switch. For Safari: title "Allow it on SpireVault", text "In Safari's toolbar, click SpireVault Sync, then Always Allow on This Website." No button: the page cannot open that, and the extension cannot talk to the page until it is allowed. If the phase is `needs-switch` in Safari (broken install), text "SpireVault Sync can't read your save folder. Open the SpireVault Sync app; it says what to fix." with the existing button (it sends `open-settings`, which opens the app).
   - Step 3, `no-folder`: hide the paste box in Safari and say "There are no Slay the Spire 2 saves on this Mac yet. Play a run and it shows up here by itself."
   - Footer: "Works in Chrome, Edge, Brave, Arc and Opera on a computer" → add "and Safari on a Mac".

5. **The `live` request (the run-you're-on strip): done.** After `claude/sync-launch` was merged in, the Safari background answers `live` with `lib/live.js`'s `liveOnce` (outside the sync queue, as in Chrome) and `status` lists `features: ["live"]`. `lib/live.js` and the new `content.js` reach the app through the Xcode project, and the release script checks every `lib/` file is byte-identical to the Chrome extension's. Checked through the real native rules: Chrome's live-save fixture comes back cleaned (no random-number state), then `same`; an account with no run answers `none`; on the real save folder it found the open run earlier (106 KB) and answers `none` when no run is open. Not yet seen in Safari itself.

## What Safari does differently (found by running it)

Three things only showed up in real Safari (26.2, macOS 26.2). Each is handled on the Safari side, without touching `content.js` or `lib/`:

1. **`chrome.runtime.sendMessage` in a content script does not hand back the reply as a promise.** The page asked, the extension answered, and the page never heard it. `WebExtension/safari-shim.js` runs just before `content.js` and gives it `browser.runtime.sendMessage`, which does. The background also answers both ways (`sendResponse` and a returned promise), since Safari versions have differed on which one arrives.
2. **Safari refuses native messages for a few seconds after about 150 in quick succession** (`SFErrorDomain error 3` in Safari's log; the native side never sees them). One message per file meant a first sync always ran into it, and the page threw the half-read sync away. `native.js` now sends the reads `lib/sync.js` asks for together (eight at a time) as one `read-many` message, keeps two messages in flight at most, and retries a refused one with waits that outlast the refusal. A first sync of 735 runs is about 125 native messages and took 1.4 s in Safari.
3. **`tabs.query({ url })` does not find SpireVault tabs**, so after the extension was updated, an open tab kept a dead bridge until reloaded. The background now lists all tabs and filters by origin, and the open page reconnects on its own (seen twice while testing).

## What was tested, and what was not

- **In Safari 26.2, end to end:** a local SpireVault copy at `http://127.0.0.1:8843` (live v265 with only the Safari browser check opened up) took in all 735 runs from the real save folder through the extension, read-only, signed out, and showed "Synced just now · 735 runs"; the run Corey finished minutes before was included; the next check found nothing new. The open page reconnected by itself after each rebuild of the extension.
- **Tests:** SaveReader's rules (39 Swift tests: system files, parent and look-alike folders, links out, `..`, backups, other save files, pipes, oversize files, depth limits, `read-many`, unknown or versionless messages); the Safari adapter, its batching and retries, and `lib/sync.js` through the real native rules (24 Node tests); the real save folder through the same rules outside Safari.
- **Builds:** Debug and Release; the Release manifest has only `app.spirevault.app`; the release script up to a `.dmg` signed with an Apple Development certificate.
- **Not tested:** notarization and a Developer ID install (needs Corey's Developer ID certificate), the extension on `https://app.spirevault.app` (the live page does not start the bridge in Safari until the page changes above ship), a Mac without Xcode, macOS 13–15, and Safari versions before 26.
