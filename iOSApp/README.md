# SpireVault for iPhone

SpireVault as a native iPhone app (SwiftUI): the same climbs, stats, co-op
and community as app.spirevault.app, read from the same account copy and
server, drawn in the site's Inked Codex look with the game's own art. Plus
what only an app can do: **co-op pings through Apple**, with **On my way**
and **Pass** on the notification.

- Bundle id `com.coreycrooks.spirevault`, team `5656G433NV`, iOS 17+, iPhone.
- Free, no purchases, no ads. Fan-made, not affiliated with Mega Crit.

## How it fits together

| Piece | Where |
| --- | --- |
| Tabs, top bar, each page | `SpireVault/Screens/` (Overview, Characters, Runs, Coop, More) |
| The site's math, ported (hand, streaks, relic and card ranking, ascensions) | `SpireVault/Stats/` |
| Climbs: the account copy, cached on the phone, pulled on open / return / every 5 min | `SpireVault/Runs/` |
| Steam sign-in (Apple's sign-in sheet, `thevault://auth` return) | `SpireVault/Core/SteamSignIn.swift` |
| Look: colors, fonts, the 8 themes | `SpireVault/Design/` |
| Pings: Apple token to the Worker, ping buttons, tapped ping opens Co-op | `PushRegistrar.swift`, `AppDelegate.swift`, `AppRouter.swift` |
| Bundled text from the site | `Resources/` (labels, manifest, codex, ascension and relic notes, news, sample climbs) |
| Worker side of pings | `Backend/src/coop-play-devices.ts`, `coop-play-messages.ts`, `coop-play-apns.ts` |
| Account deletion | `Backend/src/account.ts` (`DELETE /account`), Settings → Delete my SpireVault data |

News comes from the site's posts: `node iOSApp/scripts/build-news.mjs` writes
`Resources/news.json` and `Web/news.json` (the app reads the live one once it
is deployed). Re-run it when a post is added.

## Build

```bash
cd iOSApp && xcodegen generate
```

```bash
xcodebuild -project iOSApp/SpireVault.xcodeproj -scheme SpireVault -destination 'platform=iOS Simulator,name=iPhone 17 Pro' test
```

The app icon comes from the crest master: `node iOSApp/scripts/build-app-icon.mjs`.

## Testing in the Simulator

Simulator builds sign locally and need nothing from the Apple account. On this
Mac the Simulator even gets a real (sandbox) device token from Apple.

1. Start the `worker-app` (8837) and `web-app` (8796) launch configs. The
   worker reads `Backend/.wrangler/app-test.env`: throwaway VAPID keys and a
   throwaway APNs key, so the app's pings are "on" locally.
2. Mint a sandbox session and point the Debug app at the local stack:
   ```bash
   curl -s -X POST http://127.0.0.1:8837/_debug/coop-sandbox/act-as -H 'content-type: application/json' -d '{"steamId":"local-mako"}'
   ```
   ```bash
   xcrun simctl spawn booted defaults write com.coreycrooks.spirevault webOrigin http://127.0.0.1:8796
   ```
   ```bash
   xcrun simctl spawn booted defaults write com.coreycrooks.spirevault debugSession "local-mako|<token from the curl>"
   ```
   ```bash
   xcrun simctl spawn booted defaults write com.coreycrooks.spirevault startPath "/api/_dev-login?as=mako&next=/coop"
   ```
   (Debug builds only: Release ignores all three.)
3. In the app, Co-op → the ping switch → Allow. `GET /coop/play/devices` now
   lists "SpireVault app on iPhone", and the card says "Pings go to this phone".
4. A ping as the Worker writes it: `xcrun simctl push booted com.coreycrooks.spirevault ping.apns`
   with `{"aps":{"alert":{"title":"Party found!","body":"Boble is ready to climb."},"category":"COOP_MATCHED","interruption-level":"time-sensitive"},"url":"/coop"}`.

Proven so far (2026-11-27): the page detects the app, the switch raises iOS's
prompt, Apple's token reaches the Worker, the device shows on the card, a match
makes the Worker write "Party found!" and try Apple, and the notification shows
as Time Sensitive. **Not yet proven:** the last hop to Apple (local
`wrangler dev` cannot speak HTTP/2, so it needs a deployed Worker), and the
buttons and tap (the Simulator's synthetic touches don't reach SpringBoard's
notifications; check on a real phone or with a UI test).

## What needs the Apple account (the owner does these)

1. **App ID:** register `com.coreycrooks.spirevault` with Push Notifications and
   Time Sensitive Notifications (Xcode does it on the first signed device build).
2. **APNs auth key:** Certificates, Identifiers & Profiles → Keys → new key with
   Apple Push Notifications service. Download the `.p8` once. Then set the
   Worker secrets (never paste the key into a chat):
   ```bash
   npx --yes wrangler@4 secret put APNS_KEY_ID --config Backend/wrangler.toml
   ```
   ```bash
   npx --yes wrangler@4 secret put APNS_TEAM_ID --config Backend/wrangler.toml
   ```
   ```bash
   npx --yes wrangler@4 secret put APNS_PRIVATE_KEY --config Backend/wrangler.toml < ~/Downloads/AuthKey_XXXXXXXXXX.p8
   ```
3. **App Store Connect:** a new app named SpireVault with this bundle id, then
   TestFlight.

## Before the App Store

Done in the app: native screens for every tab, Steam sign-in, sample climbs
for visitors ("Look around"), Delete my SpireVault data, pings and their
buttons, a tapped ping opening Co-op, iPhone only, a clean Release build.

Still to do, in order:

1. **Deploy the Worker** (with Corey's OK): pings, devices and `DELETE /account`
   are not live yet. Then deploy the site, so `news.json` is live too.
2. **APNs key** and the three Worker secrets (above).
3. **Privacy policy page:** written as `Site/app-privacy.html` and linked from
   Settings → About. App Store Connect wants its URL,
   `https://spirevault.app/app-privacy`, so deploy the site page before submitting.
4. **App Store Connect:** new app "SpireVault", category Utilities or
   Reference, age rating, privacy answers (Steam ID, persona and runs are kept
   to show your stats and sync them; no tracking, no ads).
5. **Review notes:** Steam sign-in reads the player's own Slay the Spire 2
   data (guideline 4.8 exception); "Look around with sample climbs" lets the
   reviewer see every stats page without an account; give them a Steam test
   account for Co-op.
6. **Screenshots** at 6.9" and 6.5" without the AI-drawn figures (Mega Crit and
   the community dislike AI art): Runs, Run details, Cards, Ascensions.
7. Archive in Xcode (Product → Archive), upload, TestFlight, submit.
