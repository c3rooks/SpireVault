#!/bin/sh
# Xcode build step for the extension, before the bundle is signed:
# - every build except Debug answers only https://app.spirevault.app, so the
#   http://127.0.0.1 test origin is taken out of the built manifest.json, and
#   its toolbar opens https://app.spirevault.app (checked);
# - Debug keeps the test origin and its toolbar opens SV_APP_URL (project.yml),
#   the local copy of SpireVault it is tested against.
# A configuration with any other name is treated as one that ships.
# (Extension/scripts/pack.mjs does the same for the Chrome Web Store zip.)
set -eu

resources="${TARGET_BUILD_DIR}/${UNLOCALIZED_RESOURCES_FOLDER_PATH}"
manifest="$resources/manifest.json"
background="$resources/background.js"
live='const APP_HOME = "https://app.spirevault.app/";'

if [ "${CONFIGURATION:-}" = "Debug" ]; then
  # The toolbar's "Open SpireVault" goes where this build tests (SV_APP_URL in
  # project.yml), so a test build never sends the player to production.
  : "${SV_APP_URL:?project.yml sets SV_APP_URL for Debug}"
  sed -i '' "s#^$live\$#const APP_HOME = \"$SV_APP_URL\"; // Debug build (release-manifest.sh)#" "$background"
  if ! grep -q "^const APP_HOME = \"$SV_APP_URL\";" "$background"; then
    echo "error: the Debug background.js does not open $SV_APP_URL: $background" >&2
    exit 1
  fi
  echo "Debug build opens $SV_APP_URL and keeps the local test origin."
  exit 0
fi

if ! grep -q "^$live\$" "$background"; then
  echo "error: the shipped background.js does not open https://app.spirevault.app/: $background" >&2
  exit 1
fi
store='["https://app.spirevault.app/*"]'

plutil -replace host_permissions -json "$store" "$manifest"
plutil -replace content_scripts.0.matches -json "$store" "$manifest"

if grep -q -e '127\.0\.0\.1' -e 'localhost' "$manifest"; then
  echo "error: the Release manifest still names a local origin: $manifest" >&2
  exit 1
fi
echo "${CONFIGURATION:-?} manifest answers app.spirevault.app only."
