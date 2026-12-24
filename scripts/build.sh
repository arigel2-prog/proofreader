#!/usr/bin/env bash
# Builds the Chrome extension and the Outlook add-in into dist/.
# Usage: BASE_URL=https://your-site.example ADDIN_ID=<a new GUID> ADDIN_NAME="Proofreader" npm run build
set -euo pipefail
cd "$(dirname "$0")/.."

BASE_URL="${BASE_URL:-https://localhost:3000}"
BASE_URL="${BASE_URL%/}"
ADDIN_ID="${ADDIN_ID:-00000000-0000-4000-8000-000000000000}"
ADDIN_NAME="${ADDIN_NAME:-Proofreader}"
SHARED="core.js rules.js redact.js prompts.js providers.js tasks.js"
# Only for pages with a screen. Not in the check on Send.
PAGES="speech.js dictate.js"

rm -rf dist
mkdir -p dist/chrome-extension/shared dist/outlook-addin/shared

# Chrome extension
cp -r chrome-extension/. dist/chrome-extension/
for f in $SHARED $PAGES; do cp "shared/$f" dist/chrome-extension/shared/; done
(cd dist/chrome-extension && zip -qr ../proofreader-chrome.zip .)

# Outlook add-in
cp outlook-addin/taskpane.html outlook-addin/taskpane.css outlook-addin/taskpane.js \
   outlook-addin/launchevent.html outlook-addin/help.html outlook-addin/mictest.html outlook-addin/mictest.js outlook-addin/dictate.html outlook-addin/dictate.js dist/outlook-addin/
cp -r outlook-addin/assets dist/outlook-addin/
cp shared/mictest.js dist/outlook-addin/shared/
for f in $SHARED $PAGES; do cp "shared/$f" dist/outlook-addin/shared/; done
# The Send check runs in an older JavaScript engine in classic Outlook, so it is one file in ES2015.
cat $(for f in $SHARED; do echo "shared/$f"; done) outlook-addin/launchevent-src.js > dist/launchevent.all.js
npx --yes esbuild dist/launchevent.all.js --target=es2015 --outfile=dist/outlook-addin/launchevent.js --log-level=warning
rm dist/launchevent.all.js
sed -e "s#{{BASE}}#${BASE_URL}#g" -e "s#{{ID}}#${ADDIN_ID}#g" -e "s#{{NAME}}#${ADDIN_NAME}#g" \
  outlook-addin/manifest.template.xml > dist/outlook-addin/manifest.xml
printf '[[headers]]\n  for = "/*"\n  [headers.values]\n    Cache-Control = "no-cache"\n    Access-Control-Allow-Origin = "*"\n' > dist/outlook-addin/netlify.toml

echo "Built:"
echo "  dist/chrome-extension/      (load unpacked in Chrome)"
echo "  dist/proofreader-chrome.zip"
echo "  dist/outlook-addin/         (host it at ${BASE_URL}, then install manifest.xml in Outlook)"
