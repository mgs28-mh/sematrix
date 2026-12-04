#!/usr/bin/env bash
# Build the portable R that ships inside SEMatrix.app (ADR-061, docs/22 M3). macOS counterpart of
# scripts/build-r-portable.ps1.
#
# Output: build/r (R for this Mac's architecture + library/ with the runtime packages only) and
# build/rworker (worker.R + R/*.R, without renv, .Rprofile or .Renviron).
#
# Run on a Mac of the target architecture (arm64 or x86_64): R and its packages are not
# cross-built. Needs, on that Mac:
#   - CRAN's R 4.4.3 for that architecture in /Library/Frameworks (development R), and
#   - the renv library: cd rworker && Rscript -e "renv::restore()"
#     (packages without a binary in the PPM snapshot are built from source: Xcode command line
#     tools and CRAN's gfortran, https://mac.r-project.org/tools/).
#
# Steps: download CRAN's R-<v>-<arch>.pkg (SHA-256 checked against scripts/r-installer.sha256),
# expand it, copy R.framework's Resources to build/r, make it relocatable
# (scripts/mac/relocate_macho.py), copy the runtime packages and their dependencies, prune docs,
# sign (ad-hoc unless SEMATRIX_CODESIGN_IDENTITY is set), then check from a folder whose name has
# spaces and non-ASCII letters that every package loads at the version in renv.lock and that a
# PSOCK cluster starts.
#
#   scripts/mac/build-r-portable.sh [--out <dir>]
set -euo pipefail

R_VERSION="4.4.3"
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

[ "$(uname -s)" = "Darwin" ] || { echo "macOS only" >&2; exit 2; }
ARCH="$(uname -m)" # arm64 | x86_64
case "$ARCH" in
  arm64) PKG="R-$R_VERSION-arm64.pkg"; CRAN_DIR="big-sur-arm64"; TRIPLE="aarch64-apple-darwin20" ;;
  x86_64) PKG="R-$R_VERSION-x86_64.pkg"; CRAN_DIR="big-sur-x86_64"; TRIPLE="x86_64-apple-darwin20" ;;
  *) echo "unsupported architecture $ARCH" >&2; exit 2 ;;
esac
SIGN_ID="${SEMATRIX_CODESIGN_IDENTITY:--}"
R_OUT="$OUT/r"
WORKER_OUT="$OUT/rworker"
CACHE="$REPO/.cache"
RENV_LIB="$REPO/rworker/renv/library/macos/R-4.4/$TRIPLE"
RUNTIME=(seminr cSEM lavaan semTools psych nortest nanoparquet jsonlite)

[ -d "$RENV_LIB/seminr" ] || {
  echo "renv library missing: $RENV_LIB" >&2
  echo "run: cd rworker && Rscript -e 'renv::restore()'" >&2
  exit 1
}

step "download and check $PKG"
mkdir -p "$CACHE/downloads"
INSTALLER="$CACHE/downloads/$PKG"
if [ ! -f "$INSTALLER" ]; then
  curl -fL --retry 3 -o "$INSTALLER.part" "https://cran.r-project.org/bin/macosx/$CRAN_DIR/base/$PKG"
  mv "$INSTALLER.part" "$INSTALLER"
fi
ACTUAL="$(shasum -a 256 "$INSTALLER" | awk '{print $1}')"
EXPECTED="$(awk -v f="$PKG" '$2 == f {print tolower($1)}' "$REPO/scripts/r-installer.sha256")"
if [ -z "$EXPECTED" ]; then
  echo "no SHA-256 for $PKG in scripts/r-installer.sha256." >&2
  echo "Compare $ACTUAL with the checksum on https://cran.r-project.org/bin/macosx/ and add:" >&2
  echo "  $ACTUAL  $PKG" >&2
  exit 1
fi
[ "$ACTUAL" = "$EXPECTED" ] || { echo "SHA-256 mismatch for $PKG: $ACTUAL != $EXPECTED" >&2; exit 1; }
# Second check: CRAN signs its macOS installers with an Apple Developer ID Installer certificate.
pkgutil --check-signature "$INSTALLER" | grep -q "Developer ID Installer" || {
  echo "$PKG is not signed with a Developer ID Installer certificate" >&2
  exit 1
}

step "expand $PKG"
EXPANDED="$CACHE/rtmp/r-pkg-$ARCH"
rm -rf "$EXPANDED"
pkgutil --expand-full "$INSTALLER" "$EXPANDED"
RES="$(find "$EXPANDED" -type d -path "*/R.framework/Versions/*/Resources" | head -n 1)"
[ -n "$RES" ] && [ -x "$RES/bin/exec/R" ] || { echo "R.framework not found in $PKG" >&2; exit 1; }

step "copy R to $R_OUT"
rm -rf "$R_OUT"
mkdir -p "$OUT"
ditto "$RES" "$R_OUT"
# Debug symbols: not needed, and install_name_tool/codesign cannot rewrite their Mach-O files.
find "$R_OUT" -type d -name '*.dSYM' -prune -exec rm -rf {} +
# X11 and Tcl/Tk parts link to XQuartz (/opt/X11) and /opt/R/<arch>/lib, which are not bundled;
# the headless worker uses no graphics device, data editor or tcltk.
rm -rf "$R_OUT/library/tcltk"
rm -f "$R_OUT/modules/R_X11.so" "$R_OUT/modules/R_de.so" "$R_OUT/library/grDevices/libs/cairo.so"

step "make R relocatable"
# bin/R and etc/* name the framework path; make them relative to the script's own folder.
FW_PREFIX="$(grep -m1 '^R_HOME_DIR=' "$R_OUT/bin/R" | sed 's/^R_HOME_DIR=//')"
[ -n "$FW_PREFIX" ] || { echo "R_HOME_DIR not found in bin/R" >&2; exit 1; }
python3 - "$R_OUT" "$FW_PREFIX" <<'PY'
import sys
from pathlib import Path

r_home, prefix = Path(sys.argv[1]), sys.argv[2].strip("'\"")
script = r_home / "bin" / "R"
text = script.read_text()
head = '_here="$(cd "$(dirname "$0")/.." && pwd -P)"\nR_HOME_DIR="${_here}"\n'
text = text.replace(f"R_HOME_DIR={sys.argv[2]}\n", head, 1)
text = text.replace(prefix, "${R_HOME_DIR}")
script.write_text(text)
for name in ("ldpaths", "Renviron"):
    for path in (r_home / "etc").rglob(name):
        path.write_text(path.read_text().replace(prefix, "${R_HOME}"))
PY
# Rscript has R_HOME compiled in and honours RHOME: wrap it.
mv "$R_OUT/bin/Rscript" "$R_OUT/bin/Rscript.bin"
cat > "$R_OUT/bin/Rscript" <<'SH'
#!/bin/sh
# SEMatrix: the portable R lives wherever the app is; tell Rscript (ADR-061).
_bin="$(cd "$(dirname "$0")" && pwd -P)"
RHOME="$(dirname "$_bin")"
export RHOME
exec "$_bin/Rscript.bin" "$@"
SH
chmod +x "$R_OUT/bin/Rscript"

step "resolve runtime dependencies"
RSCRIPT="$R_OUT/bin/Rscript"
sign_tree() {
  # Rewritten Mach-O files lose their signature; arm64 refuses to run unsigned code.
  find "$R_OUT" -type f \( -name '*.so' -o -name '*.dylib' \) -print0 \
    | xargs -0 codesign --force --sign "$SIGN_ID" --timestamp=none >/dev/null
  codesign --force --sign "$SIGN_ID" --timestamp=none "$R_OUT/bin/exec/R" "$R_OUT/bin/Rscript.bin" >/dev/null
}
python3 "$REPO/scripts/mac/relocate_macho.py" "$R_OUT"
sign_tree
ROOTS="$(printf "'%s'," "${RUNTIME[@]}")"; ROOTS="${ROOTS%,}"
PKGS="$("$RSCRIPT" --vanilla -e "
ip <- installed.packages(lib.loc = '$RENV_LIB')
deps <- tools::package_dependencies(c($ROOTS), db = ip, which = c('Depends','Imports','LinkingTo'), recursive = TRUE)
pkgs <- sort(unique(c(c($ROOTS), unlist(deps))))
cat(pkgs[pkgs %in% rownames(ip)], sep = '\n')
")"

step "copy $(echo "$PKGS" | wc -l | tr -d ' ') packages"
while IFS= read -r pkg; do
  [ -n "$pkg" ] || continue
  [ -e "$R_OUT/library/$pkg" ] && continue # base and recommended packages of R itself
  ditto "$RENV_LIB/$pkg" "$R_OUT/library/$pkg"
done <<< "$PKGS"

step "prune doc, help, html, tests, po, sources"
rm -rf "$R_OUT/doc" "$R_OUT/tests" "$R_OUT/include" "$R_OUT/share/texmf" "$R_OUT/share/locale" \
  "$R_OUT/Tcl" "$R_OUT/fontconfig"
find "$R_OUT" -type d -name '*.dSYM' -prune -exec rm -rf {} +
for sub in doc html help tests po demo examples unitTests; do
  find "$R_OUT/library" -mindepth 2 -maxdepth 2 -type d -name "$sub" -exec rm -rf {} +
done

step "relocate and sign packages"
python3 "$REPO/scripts/mac/relocate_macho.py" "$R_OUT"
sign_tree
xattr -cr "$R_OUT"

step "copy worker to $WORKER_OUT"
rm -rf "$WORKER_OUT"
mkdir -p "$WORKER_OUT/R"
cp "$REPO/rworker/worker.R" "$REPO/rworker/renv.lock" "$WORKER_OUT/"
cp "$REPO"/rworker/R/*.R "$WORKER_OUT/R/"

step "check from a folder with spaces and non-ASCII letters, without the development R"
PROBE="$CACHE/tmp/Ñame Tés $ARCH"
rm -rf "$PROBE"
mkdir -p "$PROBE"
ditto "$R_OUT" "$PROBE/r"
LOCK="$WORKER_OUT/renv.lock"
env -i HOME="$HOME" PATH="/usr/bin:/bin" TMPDIR="$TMPDIR" LANG="en_US.UTF-8" \
  R_LIBS="$PROBE/r/library" R_LIBS_USER="$PROBE/r/library" R_LIBS_SITE="$PROBE/r/library" \
  "$PROBE/r/bin/Rscript" --vanilla -e "
lock <- jsonlite::fromJSON('$LOCK')\$Packages
for (p in c($ROOTS)) {
  suppressPackageStartupMessages(library(p, character.only = TRUE))
  v <- packageVersion(p)
  if (v != package_version(lock[[p]]\$Version)) stop(p, ' ', v, ' != renv.lock ', lock[[p]]\$Version)
}
stopifnot(startsWith(normalizePath(R.home()), normalizePath('$PROBE')))
cl <- parallel::makePSOCKcluster(2)
on.exit(parallel::stopCluster(cl))
homes <- unlist(parallel::clusterEvalQ(cl, normalizePath(R.home())))
stopifnot(all(startsWith(homes, normalizePath('$PROBE'))))
cat('R', R.version\$major, R.version\$minor, R.version\$arch, '- runtime packages and PSOCK OK\n')
"
python3 "$REPO/scripts/mac/relocate_macho.py" "$PROBE/r" --verify
rm -rf "$PROBE"

echo "portable R ready: $R_OUT ($(du -sh "$R_OUT" | cut -f1))"
