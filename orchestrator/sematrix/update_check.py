"""Offline shared-folder `latest.json` update check (ADR-026)."""

from __future__ import annotations

import hashlib
import json
import os
import shutil
from pathlib import Path
from typing import Any

from sematrix.errors import SematrixError
from sematrix.paths import tmp_root
from sematrix.profile import load_team_profile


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


def manifest_location() -> Path | None:
    """latest.json of SEMATRIX_UPDATE_JSON, else of the team profile's update folder (ADR-026)."""
    override = os.environ.get("SEMATRIX_UPDATE_JSON")
    if override:
        return Path(override)
    folder = load_team_profile()[0]["update_dir"]
    return Path(folder) / "latest.json" if folder else None


def _installer_file(folder: Path, name: str) -> Path | None:
    """Only a plain .exe name inside the release folder: the manifest cannot point elsewhere."""
    if not name.lower().endswith(".exe") or any(sign in name for sign in "/\\:"):
        return None
    path = folder / name
    return path if path.is_file() else None


def check_shared_update(
    current_version: str,
    manifest_path: Path | None = None,
) -> dict[str, Any]:
    """Read `latest.json` from a configured local/shared path (never touches the internet).

    `installable`: newer, named safely, and its SHA-256 matches. Nothing else may be started.
    """
    raw_path = manifest_path or manifest_location()
    none = {"available": False, "installable": False, "current_version": current_version}
    if raw_path is None:
        return none
    try:
        if not raw_path.is_file():
            return {**none, "problem": "manifest_missing"}
        # utf-8-sig: Windows PowerShell 5.1 and Notepad write a BOM.
        payload = json.loads(raw_path.read_text(encoding="utf-8-sig"))
        latest = str(payload.get("version", "")).strip()
    except Exception:  # noqa: BLE001 - a broken manifest or share must not break the app's start
        return {**none, "problem": "manifest_unreadable"}
    if not latest:
        return {**none, "problem": "manifest_unreadable"}
    available = _parse_semver(latest) > _parse_semver(current_version)
    installer = str(payload.get("file") or payload.get("installer") or "").strip()
    expected_sha = str(payload.get("sha256") or "").strip().lower()
    installer_file = _installer_file(raw_path.parent, installer)
    sha256_ok: bool | None = None
    if available and expected_sha and installer_file:
        try:
            sha256_ok = _sha256(installer_file) == expected_sha
        except OSError:
            sha256_ok = False
        available = sha256_ok
    return {
        "available": available,
        "installable": available and sha256_ok is True,
        "current_version": current_version,
        "latest_version": latest,
        "notes": str(payload.get("notes", "")),
        "installer": installer,
        "installer_path": str(installer_file) if installer_file else "",
        "sha256_ok": sha256_ok,
    }


def prepare_update(current_version: str) -> dict[str, str]:
    """A local copy of the team's installer whose SHA-256 matched: the file that gets started.

    The copy is hashed, so a change on the share after the check cannot slip through.
    """
    manifest = manifest_location()
    try:
        if manifest is None:
            raise ValueError("no update folder")
        payload = json.loads(manifest.read_text(encoding="utf-8-sig"))
        newer = _parse_semver(str(payload["version"])) > _parse_semver(current_version)
        expected = str(payload.get("sha256") or "").strip().lower()
        source = _installer_file(
            manifest.parent, str(payload.get("file") or payload.get("installer") or "").strip()
        )
        if not newer or not expected or source is None:
            raise ValueError("not a newer, verifiable installer")
        target = tmp_root() / "update" / source.name
        target.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(source, target)
        matches = _sha256(target) == expected
    except (OSError, ValueError, KeyError, TypeError, AttributeError) as exc:
        raise SematrixError(
            "UPDATE_NOT_INSTALLABLE", "there is no verifiable newer installer", str(exc)
        ) from exc
    if not matches:
        target.unlink(missing_ok=True)
        raise SematrixError("UPDATE_SHA_MISMATCH", "the installer does not match latest.json")
    return {"path": str(target)}
