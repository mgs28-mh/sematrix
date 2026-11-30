"""`.semproj.lock` lifecycle (docs/10): written on open, removed on close, stale after 12 hours."""

from __future__ import annotations

import json
from datetime import UTC, datetime, timedelta
from pathlib import Path

from sematrix.project import _lock_path, _read_and_touch_lock, release_lock


def _foreign_lock(path: Path, opened_at: datetime) -> None:
    info = {"user": "other", "host": "other-host", "pid": 1, "opened_at": opened_at.isoformat()}
    _lock_path(path).write_text(json.dumps(info), encoding="utf-8")


def test_own_lock_is_released(tmp_path: Path) -> None:
    project = tmp_path / "a.semproj"
    assert _read_and_touch_lock(project) is None
    assert _lock_path(project).is_file()
    assert release_lock(project) is True
    assert not _lock_path(project).exists()
    assert release_lock(project) is False


def test_foreign_lock_warns_and_is_kept(tmp_path: Path) -> None:
    project = tmp_path / "b.semproj"
    _foreign_lock(project, datetime.now(UTC) - timedelta(hours=1))
    prior = _read_and_touch_lock(project)
    assert prior is not None and prior["host"] == "other-host"
    # Reading took the lock over, so it is ours now and may be released.
    assert release_lock(project) is True


def test_foreign_lock_not_released(tmp_path: Path) -> None:
    project = tmp_path / "c.semproj"
    _foreign_lock(project, datetime.now(UTC))
    assert release_lock(project) is False
    assert _lock_path(project).is_file()


def test_stale_lock_gives_no_warning(tmp_path: Path) -> None:
    project = tmp_path / "d.semproj"
    _foreign_lock(project, datetime.now(UTC) - timedelta(hours=13))
    assert _read_and_touch_lock(project) is None
