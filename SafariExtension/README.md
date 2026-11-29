# SpireVault Sync for Safari

The Safari version of [SpireVault Sync](../Extension/README.md): new Slay the Spire 2 runs show up in [SpireVault](https://app.spirevault.app) in Safari by themselves. It is a small Mac app that carries a Safari web extension. Needs Safari 18.4 or later on a Mac.

The Chrome extension reads the save folder with `file://` fetches. Safari does not let web extensions open `file://` URLs at all, so here the reading is done by the extension's native half (Swift), which may only read inside the game's save folder. Why this design, and what the web page needs, is in [docs/sync-extension/safari.md](../docs/sync-extension/safari.md).

## Setup for players

1. Download **SpireVault Sync**, open the disk image and drag the app to Applications. Open it once.
2. In the app, click **Open Safari Settings…** and turn on **SpireVault Sync**.
3. Open SpireVault in Safari, click the **SpireVault Sync** button in the toolbar and choose **Always Allow on This Website**.

That is all. There is no folder to pick and no switch to find: the extension can see the save folder and nothing else. The app does not need to stay open.

## How it works

```
SpireVault tab ──postMessage──▶ content.js ──▶ background.js ──sendNativeMessage──▶ SafariWebExtensionHandler.swift
   (page)                      (Chrome's,      lib/sync.js (Chrome's)               SaveReader: list / read,
                                unchanged)     native.js (Safari adapter)           save folder only, read-only
```

- The page protocol, `content.js` and everything in `lib/` are the Chrome extension's own files. Xcode copies them into the app as they are (`project.yml`), and the release script checks they are byte-identical. A change there reaches both browsers.
- `WebExtension/native.js` turns `lib/sync.js`'s `readUrl(file: URL)` calls into native `list` and `read-many` requests (reads asked for together travel together: Safari refuses native messages for a few seconds after about 150 in a row), and writes folder answers in the listing format `lib/listing.js` already parses.
- `WebExtension/safari-shim.js` runs before `content.js`: Safari's `chrome.runtime.sendMessage` does not hand the reply back as a promise in a content script, `browser.runtime.sendMessage` does. What Safari does differently is written up in the docs.
- `SaveReader/` holds every rule about what may be read. It is a Swift package with its own tests, used by the extension and by the `savereader` command-line tool the tests drive.

## What it may read

Two locks, both read-only:

1. **The sandbox** (`Extension/Extension.entitlements`). macOS lets the extension see one folder, `~/Library/Application Support/SlayTheSpire2/`, read-only. Everything else on the Mac is refused by the system.
2. **SaveReader's rules** (`SaveFolderPolicy.swift`), inside that folder:
   - folders may be listed (up to six deep, which is the save layout);
   - files may be read only if they sit under `steam/<17-digit Steam ID>/` and are named `*.run` or `current_run.save` / `current_run_mp.save` (the run in progress, for the run-you're-on strip), 2 MB at most;
   - links that lead out of the folder, `..`, and anything that is not a plain absolute path are refused.

Nothing is ever written. The page can never send a path: it only says which runs it already has, as with Chrome.

## Try it on this Mac

You need Xcode and XcodeGen (`brew install xcodegen`).

1. `make run` builds the Debug app and opens it once, so Safari learns about the extension.
2. Safari → Settings → Advanced → turn on **Show features for web developers**. Then Settings → Developer → turn on **Allow unsigned extensions** (Safari asks for your password, and turns it off again when it quits).
3. Settings → Extensions → turn on **SpireVault Sync**.
4. Open a local SpireVault build at `http://127.0.0.1:<port>/?sync=1`, click the SpireVault Sync toolbar button and choose **Always Allow on This Website**.

Debug builds also answer `http://127.0.0.1` (any port); Release builds answer `https://app.spirevault.app` only. A local SpireVault build must also treat Safari as a supported browser; see the page changes in the docs.

"Open SpireVault" (the app's button and the toolbar popup's) goes to `SV_APP_URL` in `project.yml`: `http://127.0.0.1:8850/` (the local release copy) in Debug, `https://app.spirevault.app/` in Release. A test build never sends you to the live site, and `release.sh` refuses a build whose buttons open anything but the live site. A Debug build's setup window also says it needs **Allow unsigned extensions**.

To sign Debug builds with your own certificate instead of ad-hoc, put `DEVELOPMENT_TEAM` and `CODE_SIGN_IDENTITY = Apple Development` in `Config/Local.xcconfig` (not committed). Safari still wants **Allow unsigned extensions** for a build that is not notarized.

## Test

```
make test
```

- `swift test` in `SaveReader/`: listing and reading inside the folder, and refusals for everything around it (system files, the parent folder, a look-alike sibling folder, links out, `..`, backups, other save files, files over 2 MB, unknown messages).
- `node --test tests/*.test.mjs`: the Safari adapter, then the Chrome extension's `lib/sync.js` reading a copy of the fixture save folder through the real native rules.
- `node scripts/check-real-saves.mjs`: the same against this Mac's real save folder, read-only; prints counts and timings only.

## Ship (Developer ID)

```
TEAM_ID=<team ID> NOTARY_PROFILE=spirevault-notary ./scripts/release.sh
```

It archives a Release build signed with your **Developer ID Application** certificate, checks what ships, notarizes and staples the app, then builds, signs, notarizes and staples the disk image. In `~/Library/Caches/spirevault-safari/release/` it leaves two identical files, `SpireVault-Sync-<version>.dmg` and `SpireVault-Sync.dmg`. **Publish both on their own GitHub release**, tag `sync-safari-v<version>`, with `--latest=false` (the script prints the exact `gh release create` command), then point `/safari` in `Site/_redirects` and its line in `scripts/verify-site.mjs` at that tag and deploy the site.

Never attach them to the Mac app's release and never mark a Safari release latest: the Mac app's updater and spirevault.app's download buttons both take the first `.dmg` on the latest release, so a Safari dmg there would be offered to Mac app players as an update.

The certificate has to be in this Mac's keychain: Xcode → Settings → Accounts → your team → Manage Certificates… → + → Developer ID Application (a Developer ID membership alone is not enough). The one-time setup (certificate, `notarytool store-credentials`) is at the top of the script; the script never sees your Apple ID or password. `IDENTITY="Apple Development" NOTARIZE=0` rehearses everything except notarization.

Keep `MARKETING_VERSION` in `project.yml` and `version` in `WebExtension/manifest.json` the same; the script stops if they differ.

## Files

| Path | What |
|---|---|
| `project.yml` | XcodeGen spec. `make gen` writes `SpireVaultSync.xcodeproj` (not committed). |
| `App/` | The setup window (SwiftUI): turn it on in Safari, allow it on SpireVault. |
| `Extension/` | `SafariWebExtensionHandler.swift` (native messages) and the sandbox entitlements. |
| `WebExtension/` | Safari's own web files: `manifest.json`, `background.js`, `native.js` (reads through the native side, batched), `safari-shim.js` (makes `content.js`'s messages work in Safari), `popup.js`. |
| `SaveReader/` | The read-only reader and its rules, with tests. |
| `tests/` | Node tests for the adapter and for `lib/sync.js` through the native side. |
| `scripts/` | `release.sh`, `release-manifest.sh` (Xcode step), `build-app-icon.mjs`, `check-real-saves.mjs`. |
