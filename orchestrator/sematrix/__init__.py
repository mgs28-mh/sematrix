"""SEMatrix orchestrator: translates models to R packages and normalizes their output."""

from __future__ import annotations

import json
from pathlib import Path


def _read_app_version() -> str:
    pkg = Path(__file__).resolve().parents[2] / "app" / "package.json"
    if pkg.is_file():
        try:
            data = json.loads(pkg.read_text(encoding="utf-8"))
            ver = data.get("version")
            if isinstance(ver, str) and ver.strip():
                return ver.strip()
        except Exception:  # noqa: BLE001
            pass
    return "0.2.1"


__version__ = _read_app_version()
