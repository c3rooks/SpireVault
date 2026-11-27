# SpireVault Sync for Safari.
#
#   make test      native reader tests (swift) + Safari adapter tests (node)
#   make build     Debug app, ad-hoc signed (or with Config/Local.xcconfig)
#   make run       build, then open the app so Safari picks up the extension
#   make open      the Xcode project
#   make release   Developer ID build, notarized and stapled: see scripts/release.sh
#
# Builds go to ~/Library/Caches/spirevault-safari, outside the repo: it sits in
# iCloud Desktop, where build folders get offloaded and hang the tools.

.PHONY: gen build run open test test-swift test-js release clean

PROJECT   = SpireVaultSync.xcodeproj
SCHEME    = SpireVaultSync
CACHE     = $(HOME)/Library/Caches/spirevault-safari
DERIVED   = $(CACHE)/DerivedData
APP       = $(DERIVED)/Build/Products/Debug/SpireVault Sync.app
NODE     ?= $(shell command -v node 2>/dev/null || echo /opt/homebrew/opt/node@24/bin/node)

gen:
	xcodegen generate --quiet

build: gen
	@mkdir -p "$(CACHE)"
	xcodebuild -project $(PROJECT) -scheme $(SCHEME) -configuration Debug \
	  -derivedDataPath "$(DERIVED)" build > "$(CACHE)/last-build.log" 2>&1 \
	  || { tail -40 "$(CACHE)/last-build.log"; exit 1; }
	@echo "→ $(APP)"

run: build
	@osascript -e 'quit app "SpireVault Sync"' 2>/dev/null || true
	open "$(APP)"

open: gen
	open $(PROJECT)

test: test-swift test-js

test-swift:
	swift test --package-path SaveReader --scratch-path "$(CACHE)/savereader-build"

test-js:
	$(NODE) --test tests/*.test.mjs

release: gen
	./scripts/release.sh

clean:
	rm -rf "$(DERIVED)" "$(CACHE)/savereader-build" "$(CACHE)/release"
