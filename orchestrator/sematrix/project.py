"""Save and load `.semproj` ZIP archives (docs/10-project-file-format.md)."""

from __future__ import annotations

import getpass
import io
import json
import os
import socket
import uuid
import zipfile
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

import pandas as pd

from sematrix import __version__
from sematrix.data.importers import Dataset
from sematrix.errors import SematrixError

FORMAT_VERSION = 1


def _migrate_manifest(manifest: dict[str, Any]) -> dict[str, Any]:
    """Upgrade older manifest versions in-place; reject unknown future versions."""
    ver = manifest.get("format_version", 1)
    if not isinstance(ver, int) or ver < 1:
        ver = 1
    if ver > FORMAT_VERSION:
        raise SematrixError(
            "PROJECT_VERSION_UNSUPPORTED",
            f"Project format version {ver} is newer than supported ({FORMAT_VERSION}).",
        )
    migrated = dict(manifest)
    migrated["format_version"] = FORMAT_VERSION
    return migrated


def _lock_path(path: Path) -> Path:
    return path.with_name(f"{path.name}.lock")


LOCK_STALE_HOURS = 12  # docs/10: a lock older than this is ignored


def _owned_by_us(info: dict[str, Any]) -> bool:
    return bool(info.get("pid") == os.getpid() and info.get("host") == socket.gethostname())


def _is_stale(info: dict[str, Any]) -> bool:
    try:
        opened = datetime.fromisoformat(str(info.get("opened_at")))
    except ValueError:
        return True
    if opened.tzinfo is None:
        opened = opened.replace(tzinfo=UTC)
    return (datetime.now(UTC) - opened).total_seconds() > LOCK_STALE_HOURS * 3600


def release_lock(path: Path) -> bool:
    """Remove `<name>.semproj.lock` when this process wrote it (docs/10: removed on close).

    A lock written by another process or host is left alone. Returns True when a file was removed.
    """
    lp = _lock_path(path)
    try:
        info = json.loads(lp.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return False
    if not isinstance(info, dict) or not _owned_by_us(info):
        return False
    try:
        lp.unlink()
    except OSError:
        return False
    return True


def _read_and_touch_lock(path: Path) -> dict[str, Any] | None:
    """Write an informative `.semproj.lock`; return prior lock info if held by another PID/host.

    A prior lock older than LOCK_STALE_HOURS (crash, forgotten session) gives no warning.
    """
    lp = _lock_path(path)
    prior: dict[str, Any] | None = None
    if lp.is_file():
        try:
            existing = json.loads(lp.read_text(encoding="utf-8"))
            if not _owned_by_us(existing) and not _is_stale(existing):
                prior = existing
        except Exception:  # noqa: BLE001
            prior = None
    info = {
        "user": getpass.getuser(),
        "host": socket.gethostname(),
        "pid": os.getpid(),
        "opened_at": datetime.now(UTC).isoformat(),
    }
    try:
        lp.write_text(json.dumps(info, indent=2), encoding="utf-8")
    except OSError:
        pass
    return prior


def save_project(
    path: Path,
    *,
    project_uuid: str | None,
    expected_revision: str | None,
    overwrite: bool,
    dataset: Dataset | None,
    model: dict[str, Any],
    results: list[dict[str, Any]],
    narrative: dict[str, Any] | None,
    source_dataset: Dataset | None = None,
    transforms: list[dict[str, Any]] | None = None,
) -> dict[str, Any]:
    """Pack project state into `<name>.semproj.tmp` and atomically replace `path`."""
    if path.exists() and not overwrite and expected_revision:
        try:
            with zipfile.ZipFile(path, "r") as zf:
                disk_manifest = json.loads(zf.read("manifest.json").decode("utf-8"))
                disk_rev = disk_manifest.get("revision")
                if disk_rev and disk_rev != expected_revision:
                    raise SematrixError(
                        "PROJECT_CONFLICT",
                        "Project file on disk has changed since it was last opened.",
                    )
        except SematrixError:
            raise
        except Exception:  # noqa: BLE001
            pass

    now = datetime.now(UTC).isoformat()
    proj_id = project_uuid or str(uuid.uuid4())
    new_rev = str(uuid.uuid4())
    r_versions = None
    if results:
        r0 = results[0]
        r_versions = {
            "r_version": r0.get("r_version"),
            "r_packages": r0.get("r_packages", {}),
        }
    manifest: dict[str, Any] = {
        "format_version": FORMAT_VERSION,
        "project_uuid": proj_id,
        "revision": new_rev,
        "app_version": __version__,
        "modified": now,
        "dataset_id": dataset.id if dataset else None,
        "source_dataset_id": source_dataset.id if source_dataset else None,
        "result_ids": [str(r["result_id"]) for r in results],
        "r_versions": r_versions,
    }

    path.parent.mkdir(parents=True, exist_ok=True)
    tmp_path = path.with_suffix(path.suffix + ".tmp")
    with zipfile.ZipFile(tmp_path, "w", compression=zipfile.ZIP_DEFLATED) as zf:
        zf.writestr("manifest.json", json.dumps(manifest, indent=2))
        if dataset is not None:
            buf = io.BytesIO()
            dataset.frame.to_parquet(buf, index=False)
            zf.writestr(f"data/{dataset.id}.parquet", buf.getvalue())
            zf.writestr(f"data/{dataset.id}.meta.json", json.dumps(dataset.meta, indent=2))
        if source_dataset is not None and (dataset is None or source_dataset.id != dataset.id):
            sbuf = io.BytesIO()
            source_dataset.frame.to_parquet(sbuf, index=False)
            zf.writestr(f"data/{source_dataset.id}.parquet", sbuf.getvalue())
            zf.writestr(
                f"data/{source_dataset.id}.meta.json", json.dumps(source_dataset.meta, indent=2)
            )
        if transforms:
            zf.writestr("data/transforms.json", json.dumps(transforms, indent=2))
        zf.writestr("models/default.json", json.dumps(model, indent=2))
        for res in results:
            rid = str(res["result_id"])
            zf.writestr(f"results/{rid}.json", json.dumps(res))
        if narrative is not None:
            zf.writestr("narratives/default.json", json.dumps(narrative, indent=2))

    tmp_path.replace(path)
    return {"project_uuid": proj_id, "revision": new_rev, "path": str(path)}


def open_project(path: Path, *, lock: bool = True) -> dict[str, Any]:
    """Read a `.semproj` ZIP archive and return manifest, dataset, model, results, narrative.

    `lock=False` only reads (session restore after an engine restart).
    """
    if not path.is_file():
        raise SematrixError("DATA_FILE_NOT_FOUND", f"Project file not found: {path}")
    try:
        with zipfile.ZipFile(path, "r") as zf:
            manifest = _migrate_manifest(json.loads(zf.read("manifest.json").decode("utf-8")))
            dataset: Dataset | None = None
            ds_id = manifest.get("dataset_id")
            if ds_id:
                pq_bytes = zf.read(f"data/{ds_id}.parquet")
                meta = json.loads(zf.read(f"data/{ds_id}.meta.json").decode("utf-8"))
                frame = pd.read_parquet(io.BytesIO(pq_bytes))
                dataset = Dataset(id=str(ds_id), frame=frame, meta=meta)
            source_dataset: Dataset | None = dataset
            src_id = manifest.get("source_dataset_id")
            if src_id and src_id != ds_id and f"data/{src_id}.parquet" in zf.namelist():
                spq = zf.read(f"data/{src_id}.parquet")
                smeta = json.loads(zf.read(f"data/{src_id}.meta.json").decode("utf-8"))
                sframe = pd.read_parquet(io.BytesIO(spq))
                source_dataset = Dataset(id=str(src_id), frame=sframe, meta=smeta)
            transforms = (
                json.loads(zf.read("data/transforms.json").decode("utf-8"))
                if "data/transforms.json" in zf.namelist()
                else []
            )
            model = (
                json.loads(zf.read("models/default.json").decode("utf-8"))
                if "models/default.json" in zf.namelist()
                else {"constructs": [], "paths": [], "layout": {}}
            )
            results: list[dict[str, Any]] = []
            for rid in manifest.get("result_ids", []):
                r_path = f"results/{rid}.json"
                if r_path in zf.namelist():
                    results.append(json.loads(zf.read(r_path).decode("utf-8")))
            narrative = (
                json.loads(zf.read("narratives/default.json").decode("utf-8"))
                if "narratives/default.json" in zf.namelist()
                else None
            )
    except SematrixError:
        raise
    except Exception as exc:  # noqa: BLE001
        raise SematrixError(
            "DATA_PARSE_ERROR",
            f"Invalid .semproj file: {path.name}",
            str(exc),
        ) from exc

    lock_warning = _read_and_touch_lock(path) if lock else None
    return {
        "manifest": manifest,
        "dataset": dataset,
        "source_dataset": source_dataset,
        "transforms": transforms,
        "lock_warning": lock_warning,
        "model": model,
        "results": results,
        "narrative": narrative,
        "path": str(path),
    }
