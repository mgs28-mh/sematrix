"""Tests for XLSX import, interpretation rules, narrative, DOCX export, and .semproj."""

from __future__ import annotations

from pathlib import Path

import pandas as pd
import pytest
from samples import sample_result as _sample_result

from sematrix.data.importers import import_data
from sematrix.errors import SematrixError
from sematrix.export.docx_export import export_docx
from sematrix.interpret.engine import evaluate_result
from sematrix.narrative.generator import generate_narrative
from sematrix.project import open_project, save_project


def test_import_xlsx(tmp_path: Path) -> None:
    xlsx = tmp_path / "sample.xlsx"
    pd.DataFrame({"x1": [1, 2, -99], "x2": [4, 5, 6]}).to_excel(xlsx, index=False)
    ds = import_data(xlsx, missing_markers=["-99"])
    assert ds.meta["rows"] == 3
    assert ds.meta["columns"][0]["missing"] == 1


def test_interpret_evaluate() -> None:
    res = _sample_result()
    out = evaluate_result(res)
    assert out["summary"]["pass"] >= 6
    assert out["summary"]["warn"] >= 1
    assert out["summary"]["fail"] >= 1
    loadings = out["tables"]["outer_loadings"]
    assert [item["status"] for item in loadings] == ["pass", "warn", "fail"]


def test_narrative_and_docx(tmp_path: Path) -> None:
    res = _sample_result()
    nar_id = generate_narrative([res], language="id")
    nar_en = generate_narrative([res], language="en")
    # Indonesian text uses a decimal comma.
    assert "0,850" not in nar_id["text"]  # x1 passed; x2 (0,620) and x3 (0,350) are listed
    assert "0,620" in nar_id["text"]
    assert "0,510" in nar_id["text"]
    assert "0.620" in nar_en["text"]
    assert "Measurement Model Evaluation" in nar_en["text"]

    docx_path = tmp_path / "report.docx"
    export_docx(docx_path, "Laporan Uji", nar_id["text"], [res])
    assert docx_path.is_file()
    assert docx_path.stat().st_size > 1000


def test_project_save_open_and_conflict(tmp_path: Path) -> None:
    csv_path = tmp_path / "data.csv"
    csv_path.write_text("x1,y1\n1,2\n3,4\n", encoding="utf-8")
    ds = import_data(csv_path)
    proj = tmp_path / "study.semproj"
    res = _sample_result()

    saved1 = save_project(
        proj,
        project_uuid=None,
        expected_revision=None,
        overwrite=False,
        dataset=ds,
        model={
            "constructs": [{"id": "X", "indicators": ["x1"], "mode": "single_item"}],
            "paths": [],
            "layout": {},
        },
        results=[res],
        narrative={"language": "id", "text": "Bab IV"},
    )
    assert proj.is_file()

    opened = open_project(proj)
    assert opened["dataset"] is not None
    assert opened["dataset"].meta["rows"] == 2
    assert len(opened["results"]) == 1
    assert opened["narrative"]["text"] == "Bab IV"

    # Saving again with stale revision must raise PROJECT_CONFLICT unless overwrite=True
    saved2 = save_project(
        proj,
        project_uuid=saved1["project_uuid"],
        expected_revision=saved1["revision"],
        overwrite=False,
        dataset=ds,
        model={"constructs": [], "paths": [], "layout": {}},
        results=[],
        narrative=None,
    )
    assert saved2["revision"] != saved1["revision"]

    with pytest.raises(SematrixError) as exc:
        save_project(
            proj,
            project_uuid=saved1["project_uuid"],
            expected_revision=saved1["revision"],
            overwrite=False,
            dataset=ds,
            model={"constructs": [], "paths": [], "layout": {}},
            results=[],
            narrative=None,
        )
    assert exc.value.code == "PROJECT_CONFLICT"
