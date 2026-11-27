#!/bin/sh
# Xcode build step for the extension: every build except Debug answers only
# https://app.spirevault.app, so the http://127.0.0.1 test origin is taken out
# of the built manifest.json before the bundle is signed. Only Debug keeps it,
# for testing against a local copy of SpireVault; a configuration with any
# other name is treated as one that ships.
# (Extension/scripts/pack.mjs does the same for the Chrome Web Store zip.)
set -eu

[ "${CONFIGURATION:-}" = "Debug" ] && exit 0

manifest="${TARGET_BUILD_DIR}/${UNLOCALIZED_RESOURCES_FOLDER_PATH}/manifest.json"
store='["https://app.spirevault.app/*"]'

plutil -replace host_permissions -json "$store" "$manifest"
plutil -replace content_scripts.0.matches -json "$store" "$manifest"

if grep -q -e '127\.0\.0\.1' -e 'localhost' "$manifest"; then
  echo "error: the Release manifest still names a local origin: $manifest" >&2
  exit 1
fi
echo "${CONFIGURATION:-?} manifest answers app.spirevault.app only."
