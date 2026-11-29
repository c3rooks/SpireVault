# SpireVault on the App Store

What to paste into App Store Connect for SpireVault 1.0, in the order it asks.
Screenshots (6.9", 1320 × 2868, the only size an iPhone-only app needs) are
made from the Simulator with real climbs; they live outside the repo.

## New app

| Field | Value |
| --- | --- |
| Platform | iOS |
| Name | SpireVault (if taken: SpireVault: Climb Stats) |
| Primary language | English (U.S.) |
| Bundle ID | com.coreycrooks.spirevault |
| SKU | spirevault-ios |
| User access | Full access |

## App information

| Field | Value |
| --- | --- |
| Subtitle (30) | Run stats and co-op pings |
| Category | Primary: Reference. Secondary: Entertainment |
| Content rights | Yes, it shows third-party content: Slay the Spire 2 names and art (see App Review notes) |
| Age rating | Answer "None" or "No" everywhere. User-generated content: No. The app shows runs other players shared (game stats with their Steam name and avatar) but no text anyone wrote; comments and captions stay on the website. No ads, purchases, web browsing or gambling |
| Privacy policy URL | https://spirevault.app/app-privacy |

## App Privacy

Data is collected: **yes**. Tracking: **no**. Everything below is linked to the
player (it's stored under their Steam ID) and none of it is used for tracking.

| Apple's type | What it is in SpireVault | Purposes |
| --- | --- | --- |
| Identifiers → User ID | Steam ID and Steam name | App Functionality, Analytics |
| User Content → Gameplay Content | the account copy of their runs, their co-op pick and search | App Functionality |
| User Content → Other User Content | Highlights reactions | App Functionality |
| Usage Data → Product Interaction | first sign-in and sign-in days (to count players) | Analytics |

Not collected: contact info, location, contacts, photos, health, financial,
browsing or search history, diagnostics (no crash reporting), purchases, and
no advertising identifier. The push address for pings is not a device-level
ID; it is listed on the privacy page. IP addresses are only turned into a
one-way code for spam limits and forgotten within about an hour.

These match `SpireVault/PrivacyInfo.xcprivacy` and `Site/app-privacy.html`.
Change all three together.

## Version 1.0

**Promotional text (170)**

> Your Slay the Spire 2 climbs, streaks and co-op on your phone. See every run's path, relics and deck, and get a ping when a co-op partner is ready.

**Description**

> SpireVault is a free, fan-made stats tracker for Slay the Spire 2. It takes the runs SpireVault keeps from your save files and turns them into stats you can use, right on your phone.
>
> YOUR RUNS
> • Every climb, newest first, with search and filters for outcome, ascension, character and date
> • Run details: the path you took room by room, your relics, your deck and the choices you made
>
> YOUR STATS
> • Win rate by character and by ascension, with your peak marked
> • Your hand: recent form, current streak and best streak at a glance
> • Cards: the picks you take most, and how those runs end
> • Top relics: how your runs go with each relic
>
> CO-OP
> • Tap Play to be matched with the next player looking for a co-op climb
> • Pick your climber, and stable or beta branch
> • Get a ping when someone's looking or you're matched, with On my way and Pass right on the notification
>
> WHERE YOUR RUNS COME FROM
> SpireVault on your computer (the web app at app.spirevault.app, or the SpireVault Sync browser extension) reads your Slay the Spire 2 save folder and keeps a copy in your account. Sign in with Steam on your phone to see it. Not signed in yet? Look around with sample climbs.
>
> PRIVACY
> No ads, no tracking, no purchases. Delete your SpireVault data any time in Settings.
>
> SpireVault is free, open source and fan-made. It is not affiliated with or endorsed by Mega Crit Games. Slay the Spire is a trademark of Mega Crit Games.

**Keywords (100)**: `roguelike,deckbuilder,deck builder,stats,tracker,run history,win rate,co-op,ascension,relics,cards`
(no game or company names: guideline 2.3.7)

| Field | Value |
| --- | --- |
| Support URL | https://github.com/c3rooks/SpireVault/issues |
| Marketing URL | https://spirevault.app |
| Copyright | 2026 Corey Crooks |
| Version release | **Manually release this version** (approval then waits for ship day) |

## App Review information

Sign-in required: **no**. The sample climbs show every stats page without an
account, so no demo account is given. If App Review asks for one to try co-op,
answer then. Contact: your name, phone and email.

**Notes**

> SpireVault is a free companion app for the PC game Slay the Spire 2. It shows the player's own run history, which SpireVault's website and browser extension read from the game's save files on their computer.
>
> No sign-in is needed to review the app: tap "Look around with sample climbs" on the first screen. Every stats page (Overview, Characters, Runs, run details, Cards, Ascensions, Top Relics) works with the sample data.
>
> "Sign in with Steam" is optional. It opens Steam's own sign-in page in Apple's sign-in sheet (ASWebAuthenticationSession). SpireVault has no accounts of its own: it shows the player's Steam game data and matches Steam players for co-op, so the Steam account is the account (guideline 4.8). Co-op Play, Highlights and pings need a Steam account, which anyone can create for free at store.steampowered.com.
>
> Account deletion (once signed in): More › Settings › Account › Delete my SpireVault data.
>
> Notifications are opt-in, from the switch on the Co-op tab.
>
> Highlights (More › Highlights, signed in) shows runs other players shared from SpireVault's website: game stats with their Steam name and avatar, plus emoji reactions. Nobody can write text in the app, and comments and captions from the website are not shown in it.
>
> Content: the app is fan-made and free, with no ads or purchases, and says on its first screen and in Settings that it is not affiliated with Mega Crit Games. Mega Crit's content policy (https://megacrit.com/content-policy/) welcomes fan creations that are not monetized and do not claim to be official.

## Encryption

`ITSAppUsesNonExemptEncryption` is `NO` in Info.plist (HTTPS only), so App
Store Connect asks nothing.

## Before Submit

1. Deploy the Worker and set the APNs secrets (README.md): review runs against
   the live server, so `DELETE /account` and pings must be live.
2. Deploy the site, so https://spirevault.app/app-privacy answers.
3. In Xcode: Product → Archive, then Organizer → Distribute App → App Store
   Connect. Xcode makes the Apple Distribution certificate on the first upload
   and signs pings for production.
4. Fill the fields above, attach the build, choose manual release, submit.
