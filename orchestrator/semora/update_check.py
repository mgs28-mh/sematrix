"""Offline shared-folder `latest.json` update check (ADR-026)."""

from __future__ import annotations

import hashlib
import json
import os
from pathlib import Path
from typing import Any


def _sha256(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as fh:
        for chunk in iter(lambda: fh.read(1024 * 1024), b""):
            h.update(chunk)
    return h.hexdigest().lower()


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
        # utf-8-sig: Windows PowerShell 5.1 and Notepad write a BOM.
        payload = json.loads(raw_path.read_text(encoding="utf-8-sig"))
    except Exception:  # noqa: BLE001
        return {"available": False, "current_version": current_version}
    latest = str(payload.get("version", "")).strip()
    if not latest:
        return {"available": False, "current_version": current_version}
    available = _parse_semver(latest) > _parse_semver(current_version)
    installer = str(payload.get("file") or payload.get("installer") or "").strip()
    expected_sha = str(payload.get("sha256") or "").strip().lower()
    installer_file = (raw_path.parent / installer) if installer else None
    sha256_ok: bool | None = None
    if expected_sha and installer_file and installer_file.is_file():
        sha256_ok = _sha256(installer_file) == expected_sha
        if not sha256_ok:
            available = False
    return {
        "available": available,
        "current_version": current_version,
        "latest_version": latest,
        "notes": str(payload.get("notes", "")),
        "installer": installer,
        "installer_path": (
            str(installer_file) if installer_file and installer_file.is_file() else ""
        ),
        "sha256_ok": sha256_ok,
    }
