#!/bin/sh
# Builds SpireVault Sync for players: Developer ID-signed, notarized and
# stapled, in a .dmg ready to put on spirevault.app. Run it yourself; it never
# asks for, stores or prints your Apple ID or password.
#
#   TEAM_ID=<team ID> NOTARY_PROFILE=spirevault-notary ./scripts/release.sh
#
# One-time setup on this Mac (yours to do):
#   1. A "Developer ID Application" certificate: Xcode → Settings → Accounts →
#      your team → Manage Certificates… → + → Developer ID Application.
#   2. A notarization profile in your keychain:
#        xcrun notarytool store-credentials spirevault-notary --apple-id <your Apple ID> --team-id <team ID>
#      It asks for an app-specific password (account.apple.com → Sign-In and
#      Security → App-Specific Passwords) and keeps it in the keychain.
#
# Rehearsal without the Developer ID certificate or notarization (builds,
# signs with your Apple Development certificate, makes the .dmg, checks it):
#   TEAM_ID=<team ID> IDENTITY="Apple Development" NOTARIZE=0 ./scripts/release.sh
#
# Output, in ~/Library/Caches/spirevault-safari/release/:
#   SpireVault-Sync-<version>.dmg   the build, by version
#   SpireVault-Sync.dmg             the same file under the fixed name that
#                                   spirevault.app/safari links to
# Both go on their own GitHub release, tag sync-safari-v<version>, created with
# --latest=false (the script prints the command). Never put them on the Mac
# app's release: its updater installs the first .dmg on the "latest" release.
set -eu

: "${TEAM_ID:?Set TEAM_ID to your 10-character Apple team ID.}"
IDENTITY="${IDENTITY:-Developer ID Application}"
NOTARIZE="${NOTARIZE:-1}"
if [ "$NOTARIZE" = "1" ]; then
  : "${NOTARY_PROFILE:?Set NOTARY_PROFILE to the name you gave notarytool store-credentials.}"
fi

cd "$(dirname "$0")/.."
OUT="$HOME/Library/Caches/spirevault-safari/release"
VERSION=$(sed -n 's/^ *MARKETING_VERSION: *"\{0,1\}\([0-9.]*\)"\{0,1\}.*/\1/p' project.yml | head -1)
MANIFEST_VERSION=$(plutil -extract version raw -o - WebExtension/manifest.json)
if [ "$VERSION" != "$MANIFEST_VERSION" ]; then
  echo "error: project.yml says $VERSION but WebExtension/manifest.json says $MANIFEST_VERSION; make them match." >&2
  exit 1
fi
ARCHIVE="$OUT/SpireVaultSync.xcarchive"
APP="$ARCHIVE/Products/Applications/SpireVault Sync.app"
APPEX="$APP/Contents/PlugIns/SpireVault Sync Extension.appex"
ZIP="$OUT/SpireVault-Sync-$VERSION.zip"
DMG="$OUT/SpireVault-Sync-$VERSION.dmg"
DMG_LATEST="$OUT/SpireVault-Sync.dmg"
LSREGISTER=/System/Library/Frameworks/CoreServices.framework/Frameworks/LaunchServices.framework/Support/lsregister

step() { printf '\n==> %s\n' "$1"; }

# Waits for Apple's answer and stops unless it is "Accepted".
notarize() {
  result=$(xcrun notarytool submit "$1" --keychain-profile "$NOTARY_PROFILE" --wait 2>&1) || true
  printf '%s\n' "$result"
  if ! printf '%s\n' "$result" | grep -q "status: Accepted"; then
    id=$(printf '%s\n' "$result" | sed -n 's/^ *id: *//p' | head -1)
    echo "error: notarization did not pass. Details: xcrun notarytool log ${id:-<id>} --keychain-profile \"$NOTARY_PROFILE\"" >&2
    exit 1
  fi
}

step "SpireVault Sync $VERSION, signed by \"$IDENTITY\" (team $TEAM_ID)"
rm -rf "$OUT"
mkdir -p "$OUT"
xcodegen generate --quiet

step "Archive (Release: the extension answers app.spirevault.app only)"
xcodebuild -project SpireVaultSync.xcodeproj -scheme SpireVaultSync -configuration Release \
  -derivedDataPath "$OUT/DerivedData" -archivePath "$ARCHIVE" archive \
  DEVELOPMENT_TEAM="$TEAM_ID" CODE_SIGN_STYLE=Manual CODE_SIGN_IDENTITY="$IDENTITY" \
  OTHER_CODE_SIGN_FLAGS="--timestamp" > "$OUT/archive.log" 2>&1 \
  || { tail -40 "$OUT/archive.log"; echo "error: archive failed; full log: $OUT/archive.log" >&2; exit 1; }

step "Check what ships"
codesign --verify --deep --strict --verbose=2 "$APP"
if grep -q -e '127\.0\.0\.1' -e 'localhost' "$APPEX/Contents/Resources/manifest.json"; then
  echo "error: the shipped manifest names a local origin" >&2
  exit 1
fi
# Every "Open SpireVault" in what ships goes to SpireVault itself, never a test address.
[ "$(plutil -extract SVAppURL raw -o - "$APP/Contents/Info.plist")" = "https://app.spirevault.app/" ] \
  || { echo "error: the app's Open SpireVault does not go to https://app.spirevault.app/" >&2; exit 1; }
grep -q '^const APP_HOME = "https://app.spirevault.app/";$' "$APPEX/Contents/Resources/background.js" \
  || { echo "error: the extension's Open SpireVault does not go to https://app.spirevault.app/" >&2; exit 1; }
for bundle in "$APP" "$APPEX"; do
  if codesign -d --entitlements - "$bundle" 2>/dev/null | grep -q get-task-allow; then
    echo "error: $(basename "$bundle") carries the debugger entitlement; notarization would refuse it" >&2
    exit 1
  fi
  codesign -d --verbose=2 "$bundle" 2>&1 | grep -q "flags=.*runtime" \
    || { echo "error: $(basename "$bundle") is not built with the hardened runtime" >&2; exit 1; }
done
codesign -d --entitlements - "$APPEX" 2>/dev/null | grep -q "Application Support/SlayTheSpire2/" \
  || { echo "error: the extension lost its save-folder entitlement" >&2; exit 1; }
for source in ../Extension/lib/*.js ../Extension/content.js; do
  file=${source#../Extension/}
  cmp -s "$source" "$APPEX/Contents/Resources/$file" \
    || { echo "error: $file in the app differs from Extension/$file (or is missing)" >&2; exit 1; }
done
echo "ok: signed, hardened, no debugger entitlement, app.spirevault.app only (pages and Open SpireVault), lib/ identical to the Chrome extension"

if [ "$NOTARIZE" = "1" ]; then
  step "Notarize the app"
  ditto -c -k --keepParent "$APP" "$ZIP"
  notarize "$ZIP"
  xcrun stapler staple "$APP"
fi

step "Disk image"
STAGE="$OUT/dmg"
mkdir -p "$STAGE"
ditto "$APP" "$STAGE/SpireVault Sync.app"
ln -s /Applications "$STAGE/Applications"
hdiutil create -quiet -volname "SpireVault Sync" -srcfolder "$STAGE" -fs HFS+ -format UDZO -ov "$DMG"
codesign --sign "$IDENTITY" --timestamp "$DMG"
# The archived and staged copies would otherwise stay registered with macOS, and
# Safari could pick this Release build (app.spirevault.app only) over a Debug
# build being tested on 127.0.0.1.
"$LSREGISTER" -u "$APP" "$STAGE/SpireVault Sync.app" 2>/dev/null || true
rm -rf "$STAGE"

if [ "$NOTARIZE" = "1" ]; then
  step "Notarize the disk image"
  notarize "$DMG"
  xcrun stapler staple "$DMG"
  step "Gatekeeper"
  spctl --assess --type open --context context:primary-signature --verbose=2 "$DMG"
  spctl --assess --type execute --verbose=2 "$APP"
  xcrun stapler validate "$DMG"
fi

step "Done"
# Same bytes under the fixed name (the notarization ticket is stapled inside, so the copy carries it).
ditto "$DMG" "$DMG_LATEST"
cmp -s "$DMG" "$DMG_LATEST" || { echo "error: $DMG_LATEST is not an exact copy" >&2; exit 1; }
echo "$DMG"
echo "$DMG_LATEST"
echo "Publish them on their own release, never marked latest (the Mac app's updater reads latest):"
echo "  gh release create sync-safari-v$VERSION \"$DMG\" \"$DMG_LATEST\" -R c3rooks/SpireVault --latest=false --title \"SpireVault Sync for Safari $VERSION\" --notes \"SpireVault Sync for Safari $VERSION. Download it from https://spirevault.app/safari\""
echo "Then point /safari in Site/_redirects (and scripts/verify-site.mjs) at sync-safari-v$VERSION and deploy the site."
if [ "$NOTARIZE" != "1" ]; then
  echo "Rehearsal only: not notarized, so Gatekeeper will refuse it on other Macs."
fi
