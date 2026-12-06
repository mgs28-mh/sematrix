# macOS (and other POSIX) counterpart of scripts/dev-env.ps1 (ADR-061). Source it before npm, pytest
# or the app so that caches, job files and autosave stay in <repo>/.cache (git-ignored):
#   source scripts/dev-env.sh
# Works in bash and zsh.

if [ -n "${BASH_SOURCE:-}" ]; then _sematrix_here="${BASH_SOURCE[0]}"; else _sematrix_here="${(%):-%x}"; fi
SEMATRIX_REPO="$(cd "$(dirname "$_sematrix_here")/.." && pwd)"
_cache="$SEMATRIX_REPO/.cache"
mkdir -p "$_cache/npm" "$_cache/electron" "$_cache/rtmp" "$_cache/tmp" "$_cache/pytest"

export npm_config_cache="$_cache/npm"
export ELECTRON_CACHE="$_cache/electron"
export electron_config_cache="$_cache/electron"
export ELECTRON_BUILDER_CACHE="$_cache/electron-builder"
export PYINSTALLER_CONFIG_DIR="$_cache/pyinstaller"
export TMPDIR="$_cache/rtmp"
export npm_config_update_notifier=false
export npm_config_fund=false
# Engine job files and autosave (ADR-025, ADR-040); the app would use ~/Library otherwise.
export SEMATRIX_TMP="$_cache/tmp"
export SEMATRIX_WORK="$_cache/work"
export PYTEST_DEBUG_TEMPROOT="$_cache/pytest"
export PIP_NO_CACHE_DIR=1
# Development R: a portable R built by scripts/mac/build-r-portable.sh, else CRAN's R.framework
# (sematrix.sysdirs.dev_rscript). Set SEMATRIX_RSCRIPT to use another one.

echo "npm cache      -> $npm_config_cache"
echo "electron cache -> $ELECTRON_CACHE"
echo "job + test tmp -> $_cache/tmp, $_cache/pytest, autosave -> $_cache/work"
unset _sematrix_here _cache
