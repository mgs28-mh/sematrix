#!/usr/bin/env bash
# Build the macOS app for this Mac's architecture: build/installer/SEMatrix-<version>-<arch>.dmg
# (ADR-061, docs/22 M4). macOS counterpart of scripts/build-installer.ps1.
#
#   1. portable R   scripts/mac/build-r-portable.sh -> build/r, build/rworker
#   2. engine       scripts/mac/build-engine.sh     -> build/orchestrator
#   3. app          npm run build (Vite + tsc)      -> app/dist, app/dist-electron
#   4. dmg          electron-builder --mac --<arch> (file associations .smtr/.semproj)
#   5. check        scripts/check-packaged.py on SEMatrix.app/Contents/Resources (PLS vs SmartPLS 4)
#   6. latest.json  scripts/write-latest.py (merged with the other platforms of this version)
#
# Signing: ad-hoc by default (MD3, docs/22). Set SEMATRIX_CODESIGN_IDENTITY to a "Developer ID
# Application" identity to sign for distribution; notarization is a separate step (docs/22 M5).
#
#   scripts/mac/build-app.sh [--skip-r] [--skip-engine]
set -euo pipefail

REPO="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
SKIP_R=0
SKIP_ENGINE=0
while [ $# -gt 0 ]; do
  case "$1" in
    --skip-r) SKIP_R=1; shift ;;
    --skip-engine) SKIP_ENGINE=1; shift ;;
    *) echo "unknown option $1" >&2; exit 2 ;;
  esac
done
# shellcheck source=../dev-env.sh
source "$REPO/scripts/dev-env.sh" >/dev/null
step() { printf '\n#### %s\n' "$*"; }

case "$(uname -m)" in
  arm64) ARCH="arm64"; UNPACKED="mac-arm64" ;;
  x86_64) ARCH="x64"; UNPACKED="mac" ;;
  *) echo "unsupported architecture $(uname -m)" >&2; exit 2 ;;
esac

[ "$SKIP_R" = 1 ] || { step "1/6 portable R"; bash "$REPO/scripts/mac/build-r-portable.sh"; }
[ "$SKIP_ENGINE" = 1 ] || { step "2/6 engine"; bash "$REPO/scripts/mac/build-engine.sh"; }
for need in build/r/bin/Rscript build/rworker/worker.R build/orchestrator/sematrix-engine; do
  [ -e "$REPO/$need" ] || { echo "missing $need" >&2; exit 1; }
done

cd "$REPO/app"
step "3/6 app"
npm run build
step "4/6 dmg (electron-builder, $ARCH)"
# Terminals inside VS Code set this; electron-builder must see a normal Electron.
unset ELECTRON_RUN_AS_NODE
if [ -n "${SEMATRIX_CODESIGN_IDENTITY:-}" ]; then
  # Distribution signing: hardened runtime with the entitlements R needs (build-resources).
  npx electron-builder --mac --"$ARCH" --publish never \
    -c.mac.identity="$SEMATRIX_CODESIGN_IDENTITY" -c.mac.hardenedRuntime=true
else
  npx electron-builder --mac --"$ARCH" --publish never
fi
cd "$REPO"

step "5/6 check packaged engine"
"$REPO/.venv/bin/python" "$REPO/scripts/check-packaged.py" \
  "$REPO/build/installer/$UNPACKED/SEMatrix.app/Contents/Resources"

step "6/6 latest.json"
DMG="$(ls -t "$REPO"/build/installer/SEMatrix-*-"$ARCH".dmg | head -n 1)"
"$REPO/.venv/bin/python" "$REPO/scripts/write-latest.py" "$DMG" "mac-$ARCH"
echo "dmg: $DMG ($(du -h "$DMG" | cut -f1))"
