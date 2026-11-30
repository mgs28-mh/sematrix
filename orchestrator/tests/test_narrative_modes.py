"""Reflective criteria only for reflective constructs; thesis-style numbers (ADR-041)."""

from __future__ import annotations

from typing import Any

from samples import sample_result

from sematrix.interpret.engine import evaluate_result
from sematrix.narrative.generator import generate_narrative
from sematrix.result.modes import construct_modes


def _list(columns: list[str], data: list[list[Any]]) -> dict[str, Any]:
    meta = {"title": "t", "group": "g", "format": "0.000", "source": "seminr", "source_fn": "t"}
    return {"kind": "list", "columns": columns, "data": data, "meta": meta}


def _result() -> dict[str, Any]:
    res: dict[str, Any] = sample_result()
    res["constructs"] = [
        {"id": "X", "mode": "reflective"},
        {"id": "F", "mode": "formative"},
        {"id": "S", "mode": "single_item"},
    ]
    res["tables"]["outer_loadings"] = _list(
        ["indicator", "construct", "value"],
        [
            ["x1", "X", 0.85],
            ["x2", "X", 0.80],
            ["f1", "F", 0.30],
            ["f2", "F", 0.5],
            ["s1", "S", 1.0],
        ],
    )
    res["tables"]["reliability"] = _list(
        ["construct", "alpha", "rho_a", "rho_c", "ave"],
        [["X", 0.82, 0.83, 0.88, 0.70], ["F", 0.40, 1.0, 0.55, 0.20], ["S", 1, 1, 1, 1]],
    )
    res["tables"]["htmt"] = {
        "kind": "matrix",
        "index": ["X", "F", "S"],
        "columns": ["X", "F", "S"],
        "data": [[None, None, None], [0.97, None, None], [0.60, 0.99, None]],
        "meta": res["tables"]["outer_loadings"]["meta"],
    }
    return res


def test_modes_fall_back_to_loadings_for_old_results() -> None:
    res = _result()
    del res["constructs"]
    assert construct_modes(res) == {"X": "reflective", "F": "reflective", "S": "single_item"}


def test_badges_skip_formative_and_single_item() -> None:
    tables = evaluate_result(_result())["tables"]
    assert {f["key"].split(" -> ")[-1] for f in tables["outer_loadings"]} == {"X"}
    assert {f["key"].split(" -> ")[0] for f in tables["reliability"]} == {"X"}
    assert [f["value"] for f in tables["htmt"]] == []  # every pair has a non-reflective side


def test_narrative_names_excluded_constructs_and_uses_comma() -> None:
    text = generate_narrative([_result()], language="id")["text"]
    assert "- X: Cronbach's alpha = 0,820" in text
    assert "- F:" not in text and "- S:" not in text
    assert "Konstruk formatif (F)" in text
    assert "Konstruk S diukur dengan satu indikator" in text
    assert "0,970" not in text and "0,990" not in text  # HTMT pairs with F or S


def test_p_values_read_as_apa() -> None:
    res = _result()
    text = generate_narrative([res], language="id", apa_strict=True)["text"]
    assert "p = < " not in text
    en = generate_narrative([res], language="en", apa_strict=True)["text"]
    assert "p = < " not in en
    assert "0,8" not in en  # English keeps the decimal point


def test_descriptive_rules_are_marked_and_not_counted() -> None:
    res = _result()
    res["tables"]["f_squared"] = _list(["from", "to", "value"], [["X", "S", 0.001]])
    out = evaluate_result(res)
    f2 = out["tables"]["f_squared"]
    assert f2 and all(f["descriptive"] for f in f2)
    quality = [f for fs in out["tables"].values() for f in fs if not f["descriptive"]]
    for status in ("pass", "warn", "fail"):
        assert out["summary"][status] == sum(1 for f in quality if f["status"] == status)
