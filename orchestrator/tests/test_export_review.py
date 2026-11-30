"""Exports as Word and Excel will read them (W2.4, ADR-055)."""

from __future__ import annotations

from pathlib import Path
from typing import Any

import openpyxl
from docx import Document

from sematrix.export.docx_export import export_docx
from sematrix.export.xlsx_export import export_xlsx


def _result(name: str, columns: list[str], data: list[list[Any]]) -> dict[str, Any]:
    table = {"kind": "list", "columns": columns, "data": data, "meta": {"title": name}}
    return {"result_id": "r", "kind": "cb.run", "tables": {name: table}, "settings": {}}


def test_xlsx_never_turns_text_into_a_formula(tmp_path: Path) -> None:
    # lavaan's operator "=~" and any category typed by a respondent used to become formulas.
    data = [["F", "=~", "x1", 4.2], ["=1+1", "~~", "x2", 3.9]]
    path = export_xlsx(tmp_path / "out.xlsx", [_result("cb_mi", ["lhs", "op", "rhs", "mi"], data)])
    sheet = openpyxl.load_workbook(path)["cb_mi"]
    assert (sheet["B4"].value, sheet["B4"].data_type) == ("=~", "s")
    assert (sheet["A5"].value, sheet["A5"].data_type) == ("=1+1", "s")
    assert sheet["D4"].data_type == "n"


def test_docx_prints_df_whole_and_fit_indices_by_their_amos_names(tmp_path: Path) -> None:
    data = [["chisq", 103.406], ["df", 30.0], ["pvalue", 0.0000001], ["cmin_df", 3.447]]
    result = _result("cb_fit_measures", ["measure", "value"], data)
    path = export_docx(
        tmp_path / "out.docx", "Bab IV", "Teks", [result], decimal_sep=",", apa_strict=True
    )
    rows = [[c.text for c in row.cells] for row in Document(str(path)).tables[0].rows][1:]
    # "30,000" read as thirty thousand in an Indonesian thesis.
    assert rows == [["CMIN", "103,406"], ["DF", "30"], ["P", "< 0,001"], ["CMIN/DF", "3,447"]]
