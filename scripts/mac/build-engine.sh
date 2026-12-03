#!/usr/bin/env bash
# Build the engine (Python orchestrator) as a PyInstaller one-folder app: build/orchestrator
# (ADR-061, docs/22 M4). macOS counterpart of scripts/build-engine.ps1, same options.
#
# PyInstaller does not cross-build: run it on a Mac of the target architecture. Needs .venv with
#   python3 -m venv .venv && .venv/bin/python -m pip install --no-cache-dir -e "orchestrator[dev,build]"
# Afterwards the frozen engine answers one JSON-RPC request on stdin (imports, data files).
#
#   scripts/mac/build-engine.sh [--out <dir>]
set -euo pipefail

REPO="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
OUT="$REPO/build"
while [ $# -gt 0 ]; do
  case "$1" in
    --out) OUT="$2"; shift 2 ;;
    *) echo "unknown option $1" >&2; exit 2 ;;
  esac
done
# shellcheck source=../dev-env.sh
source "$REPO/scripts/dev-env.sh" >/dev/null
step() { printf '\n==> %s\n' "$*"; }

PYTHON="$REPO/.venv/bin/python"
WORK="$REPO/.cache/pyinstaller-work"
DIST="$OUT/orchestrator"
SIGN_ID="${SEMATRIX_CODESIGN_IDENTITY:--}"

"$PYTHON" -c "import PyInstaller" 2>/dev/null || {
  echo "PyInstaller missing: .venv/bin/python -m pip install --no-cache-dir -e \"orchestrator[dev,build]\"" >&2
  exit 1
}

rm -rf "$DIST"
step "PyInstaller one-folder -> $DIST ($(uname -m))"
"$PYTHON" -m PyInstaller \
  --noconfirm --clean --onedir --console \
  --name sematrix-engine \
  --distpath "$OUT" \
  --workpath "$WORK" \
  --specpath "$WORK" \
  --paths "$REPO/orchestrator" \
  --collect-data sematrix \
  --collect-data docx \
  --collect-submodules sematrix \
  --hidden-import pyreadstat._readstat_writer \
  --exclude-module tkinter \
  --exclude-module matplotlib \
  --exclude-module IPython \
  --exclude-module pytest \
  --codesign-identity "$SIGN_ID" \
  "$REPO/scripts/engine/sematrix_engine.py"
mv "$OUT/sematrix-engine" "$DIST"

step "check: frozen engine answers model.validate"
REQUEST='{"jsonrpc":"2.0","id":1,"method":"model.validate","params":{"model":{"constructs":[{"id":"A","indicators":["a1","a2"],"mode":"reflective"},{"id":"B","indicators":["b1"],"mode":"single_item"}],"paths":[{"from":"A","to":"B"}]}}}'
REPLY="$(printf '%s\n' "$REQUEST" | SEMATRIX_LOG_DIR="$REPO/.cache/logs" "$DIST/sematrix-engine" 2>/dev/null | head -n 1)"
case "$REPLY" in
  *'"valid":true'* | *'"valid": true'*) ;;
  *) echo "frozen engine check failed: $REPLY" >&2; exit 1 ;;
esac
echo "engine ready: $DIST ($(du -sh "$DIST" | cut -f1))"
