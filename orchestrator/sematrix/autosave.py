"""Autosave and crash recovery (ADR-025, ADR-040, docs/10).

Every autosave writes a complete `.smtr` snapshot to `<work_root>/<key>/autosave.smtr` plus
`info.json` (original project path, revision the user opened, time). A clean save of the project
or the user's explicit discard removes the snapshot. An engine stop does not: it cannot know
whether the work was saved (Windows logoff, closed stdin, crash of the window). A snapshot that
survives is offered for recovery on the next start.
"""

from __future__ import annotations

import json
import os
import re
import shutil
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

from sematrix import __version__
from sematrix.data.importers import Dataset
from sematrix.errors import SematrixError
from sematrix.project import save_project

AUTOSAVE_FILE = "autosave.smtr"
# Snapshots written by SEMora 0.2.0 (ADR-060), copied over by the app on its first start.
LEGACY_AUTOSAVE_FILE = "autosave.semproj"
INFO_FILE = "info.json"
_KEY = re.compile(r"^[A-Za-z0-9_-]{1,64}$")


def work_root() -> Path:
    """Working directory root: SEMATRIX_WORK, else %LOCALAPPDATA%\\SEMatrix\\work (ADR-025)."""
    override = os.environ.get("SEMATRIX_WORK")
    if override:
        return Path(override)
    local = os.environ.get("LOCALAPPDATA")
    base = Path(local) if local else Path.home() / "AppData" / "Local"
    return base / "SEMatrix" / "work"


def _folder(key: str, root: Path | None) -> Path:
    if not _KEY.match(key):
        raise SematrixError("PROJECT_AUTOSAVE_KEY_INVALID", f"invalid autosave key: {key!r}")
    return (root or work_root()) / key


def write_autosave(
    key: str,
    *,
    project_path: str | None,
    base_revision: str | None,
    project_uuid: str | None,
    dataset: Dataset | None,
    model: dict[str, Any],
    results: list[dict[str, Any]],
    narrative: dict[str, Any] | None,
    source_dataset: Dataset | None = None,
    transforms: list[dict[str, Any]] | None = None,
    root: Path | None = None,
) -> dict[str, Any]:
    """Write one snapshot for `key`, replacing the previous one. Returns the info record."""
    folder = _folder(key, root)
    saved = save_project(
        folder / AUTOSAVE_FILE,
        project_uuid=project_uuid,
        expected_revision=None,
        overwrite=True,
        dataset=dataset,
        model=model,
        results=results,
        narrative=narrative,
        source_dataset=source_dataset,
        transforms=transforms,
    )
    info = {
        "key": key,
        "project_path": project_path,
        "base_revision": base_revision,
        "project_uuid": saved["project_uuid"],
        "saved_at": datetime.now(UTC).isoformat(),
        "app_version": __version__,
        "autosave_path": str(folder / AUTOSAVE_FILE),
    }
    tmp = folder / (INFO_FILE + ".tmp")
    tmp.write_text(json.dumps(info, indent=2), encoding="utf-8")
    tmp.replace(folder / INFO_FILE)
    return info


def list_autosaves(
    root: Path | None = None, exclude: set[str] | None = None
) -> list[dict[str, Any]]:
    """Snapshots on disk, newest first. Incomplete folders (no info or no archive) are skipped."""
    base = root or work_root()
    if not base.is_dir():
        return []
    items: list[dict[str, Any]] = []
    for entry in base.iterdir():
        if not entry.is_dir() or not _KEY.match(entry.name) or entry.name in (exclude or set()):
            continue
        info_path, archive = entry / INFO_FILE, entry / AUTOSAVE_FILE
        if not archive.is_file():
            archive = entry / LEGACY_AUTOSAVE_FILE
        if not info_path.is_file() or not archive.is_file():
            continue
        try:
            info = json.loads(info_path.read_text(encoding="utf-8"))
        except (OSError, ValueError):
            continue
        if isinstance(info, dict):
            info["autosave_path"] = str(archive)
            items.append(info)
    items.sort(key=lambda i: str(i.get("saved_at", "")), reverse=True)
    return items


def discard_autosave(key: str, root: Path | None = None) -> bool:
    """Remove the snapshot folder for `key`. Returns True when something was removed."""
    folder = _folder(key, root)
    if not folder.is_dir():
        return False
    shutil.rmtree(folder, ignore_errors=True)
    return not folder.exists()
