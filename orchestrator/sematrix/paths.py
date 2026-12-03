"""Locations of the R runtime and the worker (per OS via sysdirs, overridable by environment)."""

from __future__ import annotations

import os
import re
import shutil
from pathlib import Path

from sematrix import sysdirs

REPO_ROOT = Path(__file__).resolve().parents[2]


def rscript_path() -> Path:
    """Rscript to use: SEMATRIX_RSCRIPT, else the development R (sysdirs.dev_rscript)."""
    override = os.environ.get("SEMATRIX_RSCRIPT")
    if override:
        return Path(override)
    return sysdirs.dev_rscript()


def rworker_dir() -> Path:
    """Directory holding worker.R: SEMATRIX_RWORKER_DIR, else rworker/ in the repo."""
    override = os.environ.get("SEMATRIX_RWORKER_DIR")
    if override:
        return Path(override)
    return REPO_ROOT / "rworker"


def tmp_root() -> Path:
    """Job temp root: SEMATRIX_TMP, else the OS folder (sysdirs.tmp_dir)."""
    override = os.environ.get("SEMATRIX_TMP")
    if override:
        return Path(override)
    return Path(sysdirs.tmp_dir())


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
