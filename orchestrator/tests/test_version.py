"""Version single-source and offline update-check tests."""

from __future__ import annotations

import json
from pathlib import Path

import pytest

from sematrix import __version__
from sematrix.update_check import check_shared_update


@pytest.fixture(autouse=True)
def _windows_build(update_platform: object) -> None:
    """These manifests describe the Windows installer; the macOS cases are in test_sysdirs.py."""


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


def test_update_manifest_as_the_build_script_writes_it(tmp_path: Path) -> None:
    """PowerShell 5.1 wrote a BOM, and the installer's name is under `file` (ADR-026)."""
    import hashlib

    installer = tmp_path / "SEMatrix-Setup-0.2.0.exe"
    installer.write_bytes(b"fake-installer")
    sha = hashlib.sha256(b"fake-installer").hexdigest()
    latest = tmp_path / "latest.json"
    payload = {"version": "0.2.0", "file": installer.name, "sha256": sha}
    latest.write_text(json.dumps(payload), encoding="utf-8-sig")
    res = check_shared_update("0.1.0", latest)
    assert res["available"] is True
    assert res["installer"] == installer.name
    assert res["sha256_ok"] is True

    latest.write_text(json.dumps({**payload, "sha256": "0" * 64}), encoding="utf-8")
    bad = check_shared_update("0.1.0", latest)
    assert bad["available"] is False
    assert bad["sha256_ok"] is False
