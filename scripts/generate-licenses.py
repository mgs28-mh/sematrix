"""Generate third-party license inventory from pyproject, package.json, and renv.lock (W5.9)."""

from __future__ import annotations

import json
import tomllib
from pathlib import Path

REPO = Path(__file__).resolve().parents[1]


def generate_licenses() -> str:
    lines = ["SEMora Third-Party Dependencies & Licenses", "=" * 44, ""]

    py = tomllib.loads((REPO / "orchestrator" / "pyproject.toml").read_text(encoding="utf-8"))
    lines.append("[Python - orchestrator/pyproject.toml]")
    for dep in py.get("project", {}).get("dependencies", []):
        lines.append(f"  - {dep}")
    lines.append("")

    pkg = json.loads((REPO / "app" / "package.json").read_text(encoding="utf-8"))
    lines.append("[Node / Electron - app/package.json]")
    for name, ver in sorted(pkg.get("dependencies", {}).items()):
        lines.append(f"  - {name}: {ver}")
    lines.append("")

    lock = json.loads((REPO / "rworker" / "renv.lock").read_text(encoding="utf-8"))
    lines.append(f"[R {lock.get('R', {}).get('Version', '')} - rworker/renv.lock]")
    for name, info in sorted(lock.get("Packages", {}).items()):
        lic = info.get("License", "unknown")
        ver = info.get("Version", "")
        lines.append(f"  - {name} ({ver}): {lic}")
    lines.append("")
    return "\n".join(lines)


if __name__ == "__main__":
    out = REPO / "docs" / "LICENSES-generated.txt"
    out.write_text(generate_licenses(), encoding="utf-8")
    print(f"wrote {out}")
