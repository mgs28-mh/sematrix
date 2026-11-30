"""Logs and the diagnostic package (ADR-027).

Logs go to `%APPDATA%\\SEMatrix\\logs` in the installed app (5 files x 10 MB). In development the
Electron shell sets SEMATRIX_LOG_DIR to `<repo>\\.cache\\logs`; plain `python -m sematrix` and tests
log to stderr only, so nothing is written to drive C.
"""

from __future__ import annotations

import json
import logging
import os
import platform
import sys
import zipfile
from collections import deque
from datetime import UTC, datetime
from logging.handlers import RotatingFileHandler
from pathlib import Path
from typing import Any

from sematrix import __version__
from sematrix.data.importers import Dataset

LOG_FILE = "engine.log"
LOG_MAX_BYTES = 10 * 1024 * 1024
LOG_BACKUPS = 4  # engine.log + 4 rotated files = 5 x 10 MB
RECENT_EVENTS = 200
_FORMAT = "%(asctime)s %(name)s %(levelname)s %(message)s"


def log_dir() -> Path | None:
    """SEMATRIX_LOG_DIR, else %APPDATA%\\SEMatrix\\logs for the installed engine, else None."""
    override = os.environ.get("SEMATRIX_LOG_DIR")
    if override:
        return Path(override)
    if getattr(sys, "frozen", False):
        appdata = os.environ.get("APPDATA")
        base = Path(appdata) if appdata else Path.home() / "AppData" / "Roaming"
        return base / "SEMatrix" / "logs"
    return None


class RecentEvents(logging.Handler):
    """Keeps the last warnings and errors in memory for the diagnostic package."""

    def __init__(self, size: int = RECENT_EVENTS) -> None:
        super().__init__(level=logging.WARNING)
        self.events: deque[dict[str, str]] = deque(maxlen=size)

    def emit(self, record: logging.LogRecord) -> None:
        self.events.append(
            {
                "time": datetime.fromtimestamp(record.created, UTC).isoformat(),
                "logger": record.name,
                "level": record.levelname,
                "message": record.getMessage(),
            }
        )


RECENT = RecentEvents()


def setup_logging(level: int = logging.INFO) -> Path | None:
    """Log to stderr (never stdout, ADR-017), to the rotating file, and to RECENT."""
    root = logging.getLogger()
    root.setLevel(level)
    formatter = logging.Formatter(_FORMAT)
    stderr = logging.StreamHandler(sys.stderr)
    stderr.setFormatter(formatter)
    handlers: list[logging.Handler] = [stderr, RECENT]
    folder = log_dir()
    if folder is not None:
        folder.mkdir(parents=True, exist_ok=True)
        file_handler = RotatingFileHandler(
            folder / LOG_FILE, maxBytes=LOG_MAX_BYTES, backupCount=LOG_BACKUPS, encoding="utf-8"
        )
        file_handler.setFormatter(formatter)
        handlers.append(file_handler)
    for handler in handlers:
        root.addHandler(handler)
    return folder


def export_diagnostics(
    path: Path,
    *,
    versions: dict[str, Any],
    model: dict[str, Any] | None,
    settings: dict[str, Any] | None,
    dataset: Dataset | None = None,
    include_data: bool = False,
    logs: Path | None = None,
) -> dict[str, Any]:
    """Write the diagnostic ZIP. The data set is only added when `include_data` is true."""
    folder = logs if logs is not None else log_dir()
    info = {
        "created": datetime.now(UTC).isoformat(),
        "app_version": __version__,
        "python": sys.version,
        "platform": platform.platform(),
        "frozen": bool(getattr(sys, "frozen", False)),
        **versions,
    }
    files: list[str] = []
    path.parent.mkdir(parents=True, exist_ok=True)
    with zipfile.ZipFile(path, "w", compression=zipfile.ZIP_DEFLATED) as zf:

        def put(name: str, payload: Any) -> None:
            zf.writestr(name, json.dumps(payload, indent=2, ensure_ascii=False, default=str))
            files.append(name)

        put("versions.json", info)
        put("events.json", list(RECENT.events))
        if model is not None:
            put("model.json", model)
        if settings is not None:
            put("settings.json", settings)
        if folder is not None and folder.is_dir():
            for log_file in sorted(folder.glob("*.log*")):
                zf.write(log_file, f"logs/{log_file.name}")
                files.append(f"logs/{log_file.name}")
        if include_data and dataset is not None:
            zf.writestr("data/data.csv", dataset.frame.to_csv(index=False))
            put("data/meta.json", dataset.meta)
            files.append("data/data.csv")
    with_data = include_data and dataset is not None
    return {"path": str(path), "files": files, "includes_data": with_data}
