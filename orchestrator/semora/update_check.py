"""Offline shared-folder `latest.json` update check (ADR-026)."""

from __future__ import annotations

import json
import os
from pathlib import Path
from typing import Any


def _parse_semver(version: str) -> tuple[int, ...]:
    parts: list[int] = []
    for chunk in version.lstrip("vV").split("-")[0].split("."):
        try:
            parts.append(int(chunk))
        except ValueError:
            parts.append(0)
    return tuple(parts)


def check_shared_update(
    current_version: str,
    manifest_path: Path | None = None,
) -> dict[str, Any]:
    """Read `latest.json` from a configured local/shared path (never touches the network)."""
    raw_path = manifest_path or (
        Path(os.environ["SEMORA_UPDATE_JSON"]) if os.environ.get("SEMORA_UPDATE_JSON") else None
    )
    if raw_path is None or not raw_path.is_file():
        return {"available": False, "current_version": current_version}
    try:
        payload = json.loads(raw_path.read_text(encoding="utf-8"))
    except Exception:  # noqa: BLE001
        return {"available": False, "current_version": current_version}
    latest = str(payload.get("version", "")).strip()
    if not latest:
        return {"available": False, "current_version": current_version}
    available = _parse_semver(latest) > _parse_semver(current_version)
    return {
        "available": available,
        "current_version": current_version,
        "latest_version": latest,
        "notes": str(payload.get("notes", "")),
        "installer": str(payload.get("installer", "")),
    }
