"""Third-party licenses of what the installer bundles (docs/13, W5.9).

Reads what is installed, not what is requested: the Python engine's dependency closure, the npm
runtime closure plus Electron, and every package of rworker/renv.lock. Writes
docs/LICENSES-generated.txt and the list that Help > About shows.

    .venv\\Scripts\\python scripts\\generate-licenses.py [--check]
"""

from __future__ import annotations

import json
import re
import sys
from importlib import metadata
from pathlib import Path
from typing import Any

REPO = Path(__file__).resolve().parents[1]
TEXT_OUT = REPO / "docs" / "LICENSES-generated.txt"
JSON_OUT = REPO / "app" / "src" / "renderer" / "assets" / "licenses.json"
NAME = re.compile(r"^[A-Za-z0-9_.-]+")
# Needed at run time, but nobody lists it as a dependency.
BUNDLED_PYTHON = {"name": "Python", "license": "PSF-2.0"}


def _python_license(dist: metadata.Distribution) -> str:
    meta = dist.metadata
    if expression := meta.get("License-Expression"):
        return str(expression)
    classifiers = [
        c.rsplit("::", 1)[1].strip()
        for c in meta.get_all("Classifier") or []
        if c.startswith("License ::") and c.rsplit("::", 1)[1].strip() != "OSI Approved"
    ]
    if classifiers:
        return " / ".join(dict.fromkeys(classifiers))
    first = str(meta.get("License") or "").strip().split("\n")[0].strip()
    return first if 0 < len(first) <= 80 else "see the package's LICENSE file"


def python_packages() -> list[dict[str, str]]:
    found: dict[str, dict[str, str]] = {}
    waiting = _project_requirements()
    while waiting:
        spec = waiting.pop()
        if "extra ==" in spec:
            continue
        match = NAME.match(spec)
        if not match:
            continue
        key = re.sub(r"[-_.]+", "-", match.group()).lower()
        if key in found:
            continue
        try:
            dist = metadata.distribution(match.group())
        except metadata.PackageNotFoundError:
            continue  # only needed on another platform or Python
        name = str(dist.metadata["Name"])
        found[key] = {"name": name, "version": dist.version, "license": _python_license(dist)}
        waiting.extend(dist.requires or [])
    return sorted(found.values(), key=lambda p: p["name"].lower())


def _project_requirements() -> list[str]:
    import tomllib

    project = tomllib.loads((REPO / "orchestrator/pyproject.toml").read_text(encoding="utf-8"))
    return list(project["project"]["dependencies"])


def npm_packages() -> list[dict[str, str]]:
    """From the lockfile; devDependencies are build tools, except Electron itself."""
    lock = json.loads((REPO / "app/package-lock.json").read_text(encoding="utf-8"))
    out = {}
    for path, info in lock["packages"].items():
        if not path:
            continue
        name = path.rsplit("node_modules/", 1)[-1]
        types_only = name.startswith("@types/") or name == "typescript"
        build_only = info.get("dev") or info.get("peer") or types_only
        if build_only and name != "electron":
            continue
        out[f"{name}@{info.get('version')}"] = {
            "name": name,
            "version": str(info.get("version", "")),
            "license": str(info.get("license", "see the package's LICENSE file")),
        }
    return sorted(out.values(), key=lambda p: p["name"].lower())


def r_packages() -> list[dict[str, str]]:
    lock = json.loads((REPO / "rworker/renv.lock").read_text(encoding="utf-8"))
    packages = [{"name": "R", "version": lock["R"]["Version"], "license": "GPL-2 | GPL-3"}]
    for name, info in sorted(lock["Packages"].items()):
        license_ = str(info.get("License", "see the package's LICENSE file"))
        packages.append({"name": name, "version": str(info["Version"]), "license": license_})
    return packages


def inventory() -> dict[str, Any]:
    return {
        "groups": [
            {"name": "R", "packages": r_packages()},
            {
                "name": "Python",
                "packages": [{**BUNDLED_PYTHON, "version": "3"}, *python_packages()],
            },
            {"name": "Electron, JavaScript", "packages": npm_packages()},
        ]
    }


def render(data: dict[str, Any]) -> dict[Path, str]:
    lines = ["SEMatrix Third-Party Dependencies & Licenses", "=" * 42, ""]
    for group in data["groups"]:
        lines.append(f"[{group['name']}]")
        lines += [f"  - {p['name']} {p['version']}: {p['license']}" for p in group["packages"]]
        lines.append("")
    return {
        TEXT_OUT: "\n".join(lines),
        JSON_OUT: json.dumps(data, indent=2, ensure_ascii=False) + "\n",
    }


def main() -> int:
    check = "--check" in sys.argv
    outdated = []
    for path, text in render(inventory()).items():
        if check:
            if not path.is_file() or path.read_text(encoding="utf-8") != text:
                outdated.append(path)
        else:
            path.write_text(text, encoding="utf-8", newline="\n")
            print(f"wrote {path}")
    for path in outdated:
        print(f"outdated: {path}")
    return 1 if outdated else 0


if __name__ == "__main__":
    raise SystemExit(main())
