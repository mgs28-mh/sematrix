"""W5 engine parts: team profile, verified update, column suggestions (ADR-055)."""

from __future__ import annotations

import hashlib
import json
import zipfile
from pathlib import Path
from typing import Any

import pandas as pd
import pytest

from sematrix.data.columns import suggest_kind
from sematrix.errors import SematrixError
from sematrix.interpret.engine import evaluate_result
from sematrix.jobs.rworker_client import job_timeout
from sematrix.narrative.generator import generate_narrative
from sematrix.profile import (
    export_team_profile,
    import_team_profile,
    load_team_profile,
    save_team_profile,
    standard_thresholds,
    thresholds_key,
    validate_team_profile,
)
from sematrix.update_check import check_shared_update, prepare_update


@pytest.fixture(autouse=True)
def _isolated(monkeypatch: pytest.MonkeyPatch, tmp_path: Path) -> None:
    monkeypatch.setenv("SEMATRIX_CONFIG", str(tmp_path / "config"))
    monkeypatch.setenv("SEMATRIX_TMP", str(tmp_path / "tmp"))
    monkeypatch.delenv("SEMATRIX_JOB_TIMEOUT", raising=False)
    monkeypatch.delenv("SEMATRIX_UPDATE_JSON", raising=False)


@pytest.fixture(autouse=True)
def _windows_build(update_platform: object) -> None:
    """These manifests describe the Windows installer; the macOS cases are in test_sysdirs.py."""


def _result() -> dict[str, Any]:
    loadings = {
        "kind": "list",
        "columns": ["indicator", "construct", "value"],
        "data": [["x1", "X", 0.66], ["x2", "X", 0.9]],
    }
    return {
        "result_id": "r_1",
        "kind": "pls.run",
        "n": 100,
        "r_version": "4.4.3",
        "r_packages": {"seminr": "2.6.0"},
        "settings": {},
        "constructs": [{"id": "X", "mode": "reflective"}],
        "tables": {"outer_loadings": loadings},
    }


def test_no_profile_means_the_literature() -> None:
    profile, error = load_team_profile()
    assert error is None
    assert profile["thresholds"] == {}
    assert thresholds_key(profile) == ""
    assert standard_thresholds()["loading_min"] == 0.708


def test_team_threshold_reaches_marks_and_text_without_borrowing_the_citation() -> None:
    team = save_team_profile({"name": "Standar Lab", "thresholds": {"loading_min": 0.65}})
    finding = evaluate_result(_result(), team=team)["tables"]["outer_loadings"][0]
    assert finding["status"] == "pass"
    assert finding["threshold"] == ">= 0.65"
    assert finding["source"] == "Standar Lab"
    assert evaluate_result(_result())["tables"]["outer_loadings"][0]["status"] == "warn"

    draft = generate_narrative([_result()], language="id", team=team)
    assert "≥ 0,65 (Standar Lab)" in draft["text"]
    assert "0,65 (Hair" not in draft["text"]
    assert draft["profile_key"] == thresholds_key(team) != ""
    plain = generate_narrative([_result()], language="id")
    assert "≥ 0,708 (Hair et al., 2022)" in plain["text"]
    assert plain["profile_key"] == ""


@pytest.mark.parametrize(
    ("raw", "field"),
    [
        ({"thresholds": {"loading": 0.6}}, "thresholds.loading"),
        ({"thresholds": {"ave_min": "0.5"}}, "thresholds.ave_min"),
        ({"thresholds": {"ave_min": float("nan")}}, "thresholds.ave_min"),
        ({"thresholds": {"htmt_strict": 0.95}}, "thresholds.htmt_strict"),
        ({"defaults": {"nboot": 5}}, "defaults.nboot"),
        ({"defaults": {"seed": True}}, "defaults.seed"),
        ({"defaults": {"alpha": 0.2}}, "defaults.alpha"),
        ({"update_dir": "https://contoh.id/rilis"}, "update_dir"),
        ({"update_dir": "rilis"}, "update_dir"),
        ({"job_timeout_minutes": 0}, "job_timeout_minutes"),
        ({"surprise": 1}, "surprise"),
    ],
)
def test_invalid_profile_names_the_field(raw: dict[str, Any], field: str) -> None:
    with pytest.raises(SematrixError) as caught:
        validate_team_profile(raw)
    assert caught.value.code == "PROFILE_INVALID"
    assert caught.value.message.startswith(f"{field}:")


def test_broken_file_is_reported_with_its_line(tmp_path: Path) -> None:
    (tmp_path / "config").mkdir()
    (tmp_path / "config" / "team-profile.json").write_text('{\n "name": }', encoding="utf-8")
    profile, error = load_team_profile()
    assert profile["thresholds"] == {}
    assert error and "line 2" in error


def test_profile_travels_as_a_zip(tmp_path: Path) -> None:
    saved = save_team_profile({"name": "Lab", "defaults": {"seed": 77, "nboot": 1000}})
    archive = export_team_profile(tmp_path / "team-profile.zip")
    save_team_profile({})
    assert import_team_profile(archive) == saved

    bad = tmp_path / "bad.zip"
    with zipfile.ZipFile(bad, "w") as zf:
        zf.writestr("profile.json", '{"defaults": {"nboot": 1}}')
    with pytest.raises(SematrixError):
        import_team_profile(bad)
    assert load_team_profile()[0] == saved


def test_profile_sets_the_job_timeout(monkeypatch: pytest.MonkeyPatch) -> None:
    save_team_profile({"job_timeout_minutes": 90})
    assert job_timeout() == 5400
    monkeypatch.setenv("SEMATRIX_JOB_TIMEOUT", "30")
    assert job_timeout() == 30


def _release(folder: Path, **change: Any) -> Path:
    folder.mkdir(exist_ok=True)
    (folder / "SEMatrix-Setup-9.9.9.exe").write_bytes(b"installer")
    manifest = {
        "version": "9.9.9",
        "file": "SEMatrix-Setup-9.9.9.exe",
        "sha256": hashlib.sha256(b"installer").hexdigest(),
        **change,
    }
    (folder / "latest.json").write_text(json.dumps(manifest), encoding="utf-8")
    return folder


def test_update_folder_comes_from_the_profile(tmp_path: Path) -> None:
    folder = _release(tmp_path / "rilis")
    save_team_profile({"update_dir": str(folder)})
    found = check_shared_update("0.2.0")
    assert found["available"] and found["installable"]
    copy = Path(prepare_update("0.2.0")["path"])
    assert copy.read_bytes() == b"installer"
    assert copy.parent != folder  # the copy that was hashed is the one that is started


@pytest.mark.parametrize(
    "change",
    [
        {"sha256": ""},
        {"file": "..\\SEMatrix-Setup-9.9.9.exe"},
        {"file": "SEMatrix-Setup-9.9.9.cmd"},
        {"file": "tidak-ada.exe"},
    ],
)
def test_unverifiable_installer_is_never_offered(tmp_path: Path, change: dict[str, str]) -> None:
    save_team_profile({"update_dir": str(_release(tmp_path / "rilis", **change))})
    assert not check_shared_update("0.2.0")["installable"]
    with pytest.raises(SematrixError) as caught:
        prepare_update("0.2.0")
    assert caught.value.code == "UPDATE_NOT_INSTALLABLE"


def test_changed_installer_is_refused(tmp_path: Path) -> None:
    folder = _release(tmp_path / "rilis")
    save_team_profile({"update_dir": str(folder)})
    (folder / "SEMatrix-Setup-9.9.9.exe").write_bytes(b"something else")
    with pytest.raises(SematrixError) as caught:
        prepare_update("0.2.0")
    assert caught.value.code == "UPDATE_SHA_MISMATCH"
    assert not list((tmp_path / "tmp").rglob("*.exe"))


def test_missing_update_folder_is_said(tmp_path: Path) -> None:
    save_team_profile({"update_dir": str(tmp_path / "tidak-ada")})
    assert check_shared_update("0.2.0")["problem"] == "manifest_missing"


@pytest.mark.parametrize(
    ("name", "values", "kind"),
    [
        ("no", list(range(1, 31)), "id"),
        ("urut", list(range(101, 131)), "id"),
        ("Nama", ["Ani", "Budi"], "id"),
        ("komentar", [f"jawaban {i}" for i in range(20)], "id"),
        ("kota", ["Bandung", "Solo"] * 10, "category"),
        ("gender", [1, 2] * 10, "category"),
        ("KP1", [1, 2, 3, 4, 5] * 6, "ordinal"),
        ("KP2", [1.0, 4.0, float("nan"), 7.0] * 5, "ordinal"),
        ("usia", list(range(20, 50)) * 2, "numeric"),
        ("skor", [1.5, 2.25, 3.0], "numeric"),
    ],
)
def test_column_suggestions(name: str, values: list[Any], kind: str) -> None:
    assert suggest_kind(name, pd.Series(values)) == kind


def test_default_demographics_excludes_id_and_free_text() -> None:
    from sematrix.analysis import default_demographics

    frame = pd.DataFrame(
        {
            "nama": [f"User {i}" for i in range(12)],
            "email": [f"u{i}@example.com" for i in range(12)],
            "id_responden": [f"R{i:03d}" for i in range(12)],
            "gender": ["L", "P"] * 6,
            "kota": ["Jakarta", "Bandung", "Surabaya"] * 4,
            "x1": list(range(1, 13)),
        }
    )
    assert default_demographics(frame) == ["gender", "kota"]
