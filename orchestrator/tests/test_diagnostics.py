"""Diagnostic package and log location (ADR-027)."""

from __future__ import annotations

import json
import logging
import sys
import zipfile
from logging.handlers import RotatingFileHandler
from pathlib import Path

import pytest

from sematrix import diagnostics, sysdirs
from sematrix.data.importers import import_data
from sematrix.diagnostics import RECENT, export_diagnostics, log_dir, setup_logging


def test_log_dir_only_on_request_or_when_installed(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv("SEMATRIX_LOG_DIR", raising=False)
    monkeypatch.delattr(sys, "frozen", raising=False)
    assert log_dir() is None  # dev and tests: stderr only, nothing on drive C

    monkeypatch.setattr(sys, "frozen", True, raising=False)
    # The OS folder itself (APPDATA, ~/Library/Logs) is tested in test_sysdirs.py.
    monkeypatch.setenv("APPDATA", r"X:\Users\Budi Santoso\AppData\Roaming")
    monkeypatch.setenv("HOME", "/Users/Budi Santoso")
    assert log_dir() == Path(sysdirs.log_dir())
    if sys.platform == "win32":
        assert log_dir() == Path(r"X:\Users\Budi Santoso\AppData\Roaming") / "SEMatrix" / "logs"

    monkeypatch.setenv("SEMATRIX_LOG_DIR", r"Y:\logs")
    assert log_dir() == Path(r"Y:\logs")


def test_setup_logging_rotates_5_x_10_mb(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("SEMATRIX_LOG_DIR", str(tmp_path / "logs"))
    root = logging.getLogger()
    before = list(root.handlers)
    try:
        assert setup_logging() == tmp_path / "logs"
        added = [h for h in root.handlers if h not in before]
        files = [h for h in added if isinstance(h, RotatingFileHandler)]
        assert len(files) == 1
        assert files[0].maxBytes == 10 * 1024 * 1024
        assert files[0].backupCount + 1 == 5
        logging.getLogger("sematrix.test").warning("disk penuh")
        files[0].flush()
        assert "disk penuh" in (tmp_path / "logs" / diagnostics.LOG_FILE).read_text("utf-8")
    finally:
        for handler in [h for h in root.handlers if h not in before]:
            root.removeHandler(handler)
            handler.close()


def test_export_leaves_data_out_unless_asked(tmp_path: Path) -> None:
    logs = tmp_path / "logs"
    logs.mkdir()
    (logs / "engine.log").write_text("line\n", encoding="utf-8")
    (logs / "engine.log.1").write_text("older\n", encoding="utf-8")
    csv = tmp_path / "rahasia.csv"
    csv.write_text("x1,x2\n1,2\n", encoding="utf-8")
    ds = import_data(csv)
    record = {"name": "sematrix.jobs", "levelname": "WARNING", "msg": "oops"}
    RECENT.emit(logging.makeLogRecord(record))

    out = export_diagnostics(
        tmp_path / "diag.zip",
        versions={"r_version": "4.4.3"},
        model={"constructs": []},
        settings={"nboot": 5000},
        dataset=ds,
        include_data=False,
        logs=logs,
    )
    assert out["includes_data"] is False
    with zipfile.ZipFile(out["path"]) as zf:
        names = set(zf.namelist())
        assert {"versions.json", "events.json", "model.json", "settings.json"} <= names
        assert {"logs/engine.log", "logs/engine.log.1"} <= names
        assert not any(n.startswith("data/") for n in names)
        assert json.loads(zf.read("versions.json"))["r_version"] == "4.4.3"
        assert any(e["message"] == "oops" for e in json.loads(zf.read("events.json")))

    with_data = export_diagnostics(
        tmp_path / "diag2.zip",
        versions={},
        model=None,
        settings=None,
        dataset=ds,
        include_data=True,
        logs=logs,
    )
    with zipfile.ZipFile(with_data["path"]) as zf:
        assert zf.read("data/data.csv").decode("utf-8").startswith("x1,x2")


def test_rworker_vanilla_only_when_installed(monkeypatch: pytest.MonkeyPatch) -> None:
    from sematrix.jobs.rworker_client import rworker_command

    rscript = Path(r"C:\Program Files\R\bin\x64\Rscript.exe")
    monkeypatch.delenv("SEMATRIX_R_VANILLA", raising=False)
    assert rworker_command(rscript) == [str(rscript), "worker.R"]
    monkeypatch.setenv("SEMATRIX_R_VANILLA", "1")
    assert rworker_command(rscript) == [str(rscript), "--vanilla", "worker.R"]


def test_clean_tmp_removes_only_job_folders(tmp_path: Path) -> None:
    from sematrix.paths import clean_tmp

    (tmp_path / "a1b2c3d4").mkdir()
    (tmp_path / "a1b2c3d4" / "data.parquet").write_bytes(b"x")
    (tmp_path / "keep-me").mkdir()
    (tmp_path / "0123abcd.txt").write_text("file, not a folder", encoding="utf-8")
    assert clean_tmp(tmp_path) == 1
    assert sorted(p.name for p in tmp_path.iterdir()) == ["0123abcd.txt", "keep-me"]
    assert clean_tmp(tmp_path / "missing") == 0
