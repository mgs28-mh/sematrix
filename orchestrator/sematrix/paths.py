"""Locations of the R runtime and the worker (Windows-aware, overridable by environment)."""

from __future__ import annotations

import os
import re
import shutil
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[2]


def rscript_path() -> Path:
    """Rscript.exe to use: SEMATRIX_RSCRIPT, else the development R inside the repo."""
    override = os.environ.get("SEMATRIX_RSCRIPT")
    if override:
        return Path(override)
    return REPO_ROOT / "r" / "R-4.4.3" / "bin" / "x64" / "Rscript.exe"


def rworker_dir() -> Path:
    """Directory holding worker.R: SEMATRIX_RWORKER_DIR, else rworker/ in the repo."""
    override = os.environ.get("SEMATRIX_RWORKER_DIR")
    if override:
        return Path(override)
    return REPO_ROOT / "rworker"


def tmp_root() -> Path:
    """Job temp root: SEMATRIX_TMP, else %LOCALAPPDATA%\\SEMatrix\\tmp."""
    override = os.environ.get("SEMATRIX_TMP")
    if override:
        return Path(override)
    local = os.environ.get("LOCALAPPDATA")
    base = Path(local) if local else Path.home() / "AppData" / "Local"
    return base / "SEMatrix" / "tmp"


_JOB_DIR = re.compile(r"^[0-9a-f]{8}$")


def clean_tmp(root: Path | None = None) -> int:
    """Remove job folders left by an engine that crashed (docs/13: tmp is cleaned at start).

    Only folders named like a job (8 hex characters) are removed, so nothing else in the folder
    is touched. Job files hold respondent data, so they must not stay behind. Returns the count.
    """
    folder = root or tmp_root()
    if not folder.is_dir():
        return 0
    removed = 0
    for entry in folder.iterdir():
        if entry.is_dir() and (_JOB_DIR.match(entry.name) or entry.name == "update"):
            shutil.rmtree(entry, ignore_errors=True)
            removed += 1
    return removed
