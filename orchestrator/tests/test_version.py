"""Version single-source and offline update-check tests."""

from __future__ import annotations

import json
from pathlib import Path

from semora import __version__
from semora.update_check import check_shared_update


def test_version_matches_package_json() -> None:
    pkg = Path(__file__).resolve().parents[2] / "app" / "package.json"
    data = json.loads(pkg.read_text(encoding="utf-8"))
    assert __version__ == data["version"]


def test_shared_update_check(tmp_path: Path) -> None:
    latest = tmp_path / "latest.json"
    latest.write_text(json.dumps({"version": "0.2.0", "notes": "Bug fixes"}), encoding="utf-8")
    res = check_shared_update("0.1.0", latest)
    assert res["available"] is True
    assert res["latest_version"] == "0.2.0"

    same = check_shared_update("0.2.0", latest)
    assert same["available"] is False
