"""Add one installer to latest.json (ADR-026, ADR-061, docs/22 M5).

Usage (after a build, from the repo root):
    python scripts/write-latest.py <installer> <platform>   # win-x64, mac-arm64 or mac-x64

latest.json sits next to the installer. Each platform is built on its own machine or runner, so the
file is merged: entries of the same version are kept, a different version starts a new file. The
Windows installer is also written at the top (`file`, `sha256`), because SEMatrix 0.2.x reads only
that. Written as UTF-8 without a BOM (0.1.0 could not read a BOM). Standard library only.
"""

from __future__ import annotations

import hashlib
import json
import sys
from pathlib import Path
from typing import Any

PLATFORMS = ("win-x64", "mac-arm64", "mac-x64")
REPO = Path(__file__).resolve().parents[1]


def sha256(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as fh:
        for chunk in iter(lambda: fh.read(1024 * 1024), b""):
            h.update(chunk)
    return h.hexdigest().lower()


def merge(
    existing: dict[str, Any] | None, version: str, key: str, name: str, digest: str
) -> dict[str, Any]:
    """The manifest after adding `name` as the installer of `key` for `version`."""
    if key not in PLATFORMS:
        raise ValueError(f"unknown platform {key!r}; expected one of {', '.join(PLATFORMS)}")
    same = existing is not None and str(existing.get("version")) == version
    files: dict[str, Any] = dict(existing.get("files") or {}) if same and existing else {}
    files[key] = {"file": name, "sha256": digest}
    manifest: dict[str, Any] = {
        "version": version,
        "notes": str(existing.get("notes", "")) if same and existing else "",
        "files": {k: files[k] for k in PLATFORMS if k in files},
    }
    if "win-x64" in files:
        manifest["file"] = files["win-x64"]["file"]
        manifest["sha256"] = files["win-x64"]["sha256"]
    return manifest


def main(argv: list[str]) -> int:
    if len(argv) != 3:
        print(__doc__, file=sys.stderr)
        return 2
    installer, key = Path(argv[1]).resolve(), argv[2]
    if not installer.is_file():
        print(f"installer not found: {installer}", file=sys.stderr)
        return 1
    version = json.loads((REPO / "app" / "package.json").read_text(encoding="utf-8"))["version"]
    target = installer.parent / "latest.json"
    existing = None
    if target.is_file():
        existing = json.loads(target.read_text(encoding="utf-8-sig"))
    manifest = merge(existing, version, key, installer.name, sha256(installer))
    target.write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")
    entry = manifest["files"][key]
    print(f"{target}: {key} = {entry['file']} (sha256 {entry['sha256']})")
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv))
