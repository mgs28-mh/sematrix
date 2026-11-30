"""What leaves the app must match the run it claims to come from (audit 2026-11-22, A1-A4, A8)."""

from __future__ import annotations

import copy
import json
from pathlib import Path
from typing import Any

import pytest
from docx import Document
from samples import sample_result
from test_rpc_schema import NoWorker, _call

from sematrix.autosave import list_autosaves
from sematrix.export.docx_export import export_docx
from sematrix.narrative.generator import generate_narrative
from sematrix.rpc.server import Server

MODEL: dict[str, Any] = {
    "constructs": [
        {"id": "X", "indicators": ["x1", "x2"], "mode": "reflective"},
        {"id": "Y", "indicators": ["y1"], "mode": "single_item"},
    ],
    "paths": [{"from": "X", "to": "Y"}],
}


def _run(result_id: str, r2: float, created_at: str | None = None) -> dict[str, Any]:
    result: dict[str, Any] = copy.deepcopy(sample_result())
    result.update(result_id=result_id, kind="pls.run")
    result["tables"]["r_squared"]["data"] = [["Y", r2, r2 - 0.01]]
    if created_at:
        result["created_at"] = created_at
    return result


def _describe() -> dict[str, Any]:
    result: dict[str, Any] = copy.deepcopy(sample_result())
    result.update(result_id="r_describe", kind="data.describe")
    result["tables"] = {
        "descriptives": {
            "kind": "list",
            "columns": ["indicator", "skewness", "excess_kurtosis"],
            "data": [["x1", 0.2, 0.1], ["x2", -0.4, 0.3]],
        },
        "missing_summary": {
            "kind": "list",
            "columns": ["rows", "complete_rows", "missing_cells", "missing_share"],
            "data": [[344, 336, 11, 0.01]],
        },
    }
    return result


@pytest.fixture()
def srv(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> tuple[Server, list[dict[str, Any]]]:
    monkeypatch.setenv("SEMATRIX_WORK", str(tmp_path / "work"))
    sent: list[dict[str, Any]] = []
    return Server(sent.append, worker_factory=NoWorker), sent  # type: ignore[arg-type]


# A1 ---------------------------------------------------------------------------------------------


def test_narrative_reports_the_newest_run_of_a_kind() -> None:
    newest, older = _run("new", 0.562), _run("old", 0.381)
    out = generate_narrative([newest, older])  # the app lists results newest first
    assert "0,562" in out["text"]
    assert "0,381" not in out["text"]
    assert {s["result_id"] for s in out["spans"]} == {"new"}


def test_created_at_outranks_list_order() -> None:
    older = _run("old", 0.381, "2026-11-22T08:00:00+00:00")
    newest = _run("new", 0.562, "2026-11-22T09:00:00+00:00")
    text = generate_narrative([older, newest])["text"]
    assert "0,562" in text
    assert "0,381" not in text


def test_docx_tables_come_from_the_newest_run(tmp_path: Path) -> None:
    out = export_docx(
        tmp_path / "bab4.docx",
        title="Bab IV",
        narrative_text="",
        results=[_run("new", 0.562), _run("old", 0.381)],
    )
    cells = {c.text for t in Document(str(out)).tables for row in t.rows for c in row.cells}
    assert "0.562" in cells
    assert "0.381" not in cells


# A2 ---------------------------------------------------------------------------------------------


@pytest.mark.parametrize(("language", "word"), [("id", "2 indikator"), ("en", "2 ")])
def test_descriptives_print_the_number_of_indicators(language: str, word: str) -> None:
    text = generate_narrative([_describe()], language=language)["text"]
    assert "built-in" not in text
    assert "0x" not in text
    assert word in text


def test_descriptive_sentences_do_not_run_together() -> None:
    text = generate_narrative([_describe()], language="id")["text"]
    assert "lengkap.Nilai" not in text


# A3, A7: a result says what it was computed from -------------------------------------------------


def test_job_result_records_its_inputs(
    srv: tuple[Server, list[dict[str, Any]]], tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    server, _ = srv
    csv = tmp_path / "d.csv"
    csv.write_text("x1,x2,y1\n1,2,3\n2,3,3\n3,5,4\n", encoding="utf-8")
    dataset = _call(srv, "data.import", {"path": str(csv), "missing_markers": ["-99"]})
    jobs: list[Any] = []
    monkeypatch.setattr(server._jobs, "submit", lambda kind, fn: jobs.append(fn) or "j_test")
    monkeypatch.setattr("sematrix.rpc.server.run_pls", lambda *a, **k: {"tables": {}})
    _call(srv, "pls.run", {"dataset_id": dataset["dataset_id"], "model": MODEL})

    result = jobs[0](None, lambda message: None)
    assert result["inputs"]["dataset_id"] == dataset["dataset_id"]
    assert result["inputs"]["model"] == MODEL
    assert result["inputs"]["data_options"]["missing_markers"] == ["-99"]
    assert result["created_at"]


# A4 ---------------------------------------------------------------------------------------------


def test_engine_stop_keeps_unsaved_work(srv: tuple[Server, list[dict[str, Any]]]) -> None:
    """Only a save or an explicit discard may remove a snapshot (Windows logoff, closed stdin)."""
    model = {**MODEL, "layout": {}}
    _call(srv, "project.autosave", {"autosave_key": "unsaved", "model": model, "result_ids": []})
    srv[0].close()
    assert [item["key"] for item in list_autosaves()] == ["unsaved"]


# A8 ---------------------------------------------------------------------------------------------


def test_restarted_engine_gets_session_back(
    srv: tuple[Server, list[dict[str, Any]]], tmp_path: Path
) -> None:
    csv = tmp_path / "d.csv"
    csv.write_text("x1,x2,y1\n1,2,3\n2,3,3\n", encoding="utf-8")
    dataset = _call(srv, "data.import", {"path": str(csv)})
    snapshot = _call(
        srv,
        "project.autosave",
        {
            "autosave_key": "session",
            "dataset_id": dataset["dataset_id"],
            "model": {**MODEL, "layout": {}},
            "result_ids": [],
        },
    )
    sent: list[dict[str, Any]] = []
    fresh = (Server(sent.append, worker_factory=NoWorker), sent)  # type: ignore[arg-type]
    result = _run("kept", 0.5)
    reply = _call(
        fresh,
        "session.restore",
        {"path": snapshot["autosave_path"], "results": [json.loads(json.dumps(result))]},
    )
    assert reply["dataset_ids"] == [dataset["dataset_id"]]
    assert _call(fresh, "result.get", {"result_id": "kept"})["result_id"] == "kept"
    preview = _call(fresh, "data.preview", {"dataset_id": dataset["dataset_id"]})
    assert preview["total_rows"] == 2
