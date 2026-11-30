"""Autosave and crash recovery (ADR-025, ADR-040), through the RPC server and its schemas."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import pytest
from test_rpc_schema import NoWorker, _call

from sematrix.autosave import discard_autosave, list_autosaves, write_autosave
from sematrix.errors import SematrixError
from sematrix.project import open_project
from sematrix.rpc.server import Server

MODEL = {
    "constructs": [{"id": "X", "indicators": ["x1", "x2"], "mode": "reflective"}],
    "paths": [],
    "layout": {},
}


@pytest.fixture()
def work(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Path:
    root = tmp_path / "work"
    monkeypatch.setenv("SEMATRIX_WORK", str(root))
    return root


def _server() -> tuple[Server, list[dict[str, Any]]]:
    sent: list[dict[str, Any]] = []
    return Server(sent.append, worker_factory=NoWorker), sent  # type: ignore[arg-type]


def test_snapshot_round_trip(work: Path) -> None:
    info = write_autosave(
        "k1",
        project_path=None,
        base_revision=None,
        project_uuid=None,
        dataset=None,
        model=MODEL,
        results=[],
        narrative=None,
    )
    assert Path(info["autosave_path"]).is_file()
    assert [i["key"] for i in list_autosaves()] == ["k1"]
    assert list_autosaves(exclude={"k1"}) == []
    assert discard_autosave("k1") is True
    assert list_autosaves() == []


def test_key_must_be_a_plain_name(work: Path) -> None:
    with pytest.raises(SematrixError):
        discard_autosave("..\\evil")


def test_snapshot_survives_until_saved_or_discarded(work: Path, tmp_path: Path) -> None:
    csv = tmp_path / "d.csv"
    csv.write_text("x1,x2\n1,2\n2,3\n3,5\n", encoding="utf-8")

    # Session 1 autosaves, then "crashes" (close() is never called).
    s1 = _server()
    ds = _call(s1, "data.import", {"path": str(csv)})
    project = str(tmp_path / "studi.smtr")
    snap = _call(
        s1,
        "project.autosave",
        {
            "autosave_key": "u-1",
            "project_path": project,
            "base_revision": "rev-a",
            "dataset_id": ds["dataset_id"],
            "model": MODEL,
            "result_ids": [],
        },
    )
    assert _call(s1, "project.recovery_list", {})["items"] == []  # own snapshot is not offered

    # Session 2 finds it, opens it, and saves to the original path.
    s2 = _server()
    items = _call(s2, "project.recovery_list", {})["items"]
    assert [(i["key"], i["project_path"], i["base_revision"]) for i in items] == [
        ("u-1", project, "rev-a")
    ]
    opened = _call(s2, "project.open", {"path": snap["autosave_path"]})
    assert opened["model"]["constructs"][0]["id"] == "X"
    _call(
        s2,
        "project.save",
        {
            "path": project,
            "autosave_key": "u-1",
            "dataset_id": opened["dataset"]["dataset_id"],
            "model": MODEL,
            "result_ids": [],
        },
    )
    assert list_autosaves() == []

    # An engine stop keeps the snapshot of unsaved work and still releases the project lock.
    _call(s2, "project.autosave", {"autosave_key": "u-2", "model": MODEL, "result_ids": []})
    assert (work / "u-2").is_dir()
    s2[0].close()
    assert (work / "u-2").is_dir()
    assert not Path(project + ".lock").exists()


def test_recovery_discard(work: Path) -> None:
    write_autosave(
        "old",
        project_path=None,
        base_revision=None,
        project_uuid=None,
        dataset=None,
        model=MODEL,
        results=[],
        narrative=None,
    )
    srv = _server()
    assert _call(srv, "project.recovery_discard", {"autosave_key": "old"}) == {"ok": True}
    assert json.dumps(_call(srv, "project.recovery_list", {})) == '{"items": []}'


def test_semora_snapshot_is_still_offered(work: Path) -> None:
    """A SEMora 0.2.0 snapshot (`autosave.semproj`, copied over by the app) is listed and opens."""
    info = write_autosave(
        "old",
        project_path=None,
        base_revision=None,
        project_uuid=None,
        dataset=None,
        model=MODEL,
        results=[],
        narrative=None,
    )
    current = Path(info["autosave_path"])
    legacy = current.with_name("autosave.semproj")
    current.rename(legacy)
    listed = list_autosaves()
    assert [i["autosave_path"] for i in listed] == [str(legacy)]
    assert open_project(legacy, lock=False)["model"]["constructs"][0]["id"] == "X"
