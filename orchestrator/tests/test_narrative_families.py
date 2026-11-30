"""Chapter IV for CB-SEM and PLSc names its own method and prints its own numbers (C12, B7)."""

from __future__ import annotations

from typing import Any

import pytest
from samples import sample_result

from sematrix.interpret.engine import evaluate_result
from sematrix.narrative.generator import generate_narrative


def _tbl(columns: list[str], data: list[list[Any]]) -> dict[str, Any]:
    return {"kind": "list", "columns": columns, "data": data, "meta": {"title": "t"}}


def _cb() -> dict[str, Any]:
    result: dict[str, Any] = dict(sample_result())
    result.update(
        result_id="cb1",
        kind="cb.run",
        r_packages={"lavaan": "0.7-3", "semTools": "0.5-10", "seminr": "2.6.0"},
        settings={"estimator": "ML"},
        constructs=[{"id": "X", "mode": "reflective"}, {"id": "Y", "mode": "reflective"}],
    )
    est = ["est", "se", "z", "p", "std_all", "ci_lo", "ci_hi"]
    result["tables"] = {
        "cb_fit_measures": _tbl(
            ["measure", "value"],
            [
                ["chisq", 105.121],
                ["df", 30],
                ["pvalue", 0.0004],
                ["cfi", 0.956],
                ["tli", 0.933],
                ["rmsea", 0.086],
                ["srmr", 0.059],
            ],
        ),
        "cb_loadings": _tbl(
            ["indicator", "construct", *est],
            [["x1", "X", 1.0, 0.0, None, None, 0.812, 1.0, 1.0]],
        ),
        "cb_reliability": _tbl(["construct", "cr", "ave"], [["X", 0.856, 0.644]]),
        "cb_htmt": {
            "kind": "matrix",
            "index": ["X", "Y"],
            "columns": ["X", "Y"],
            "data": [[None, None], [0.733, None]],
        },
        "cb_paths": _tbl(
            ["from", "to", *est], [["X", "Y", 0.61, 0.07, 8.7, 0.0001, 0.577, 0.47, 0.75]]
        ),
        "cb_r2": _tbl(["construct", "r2"], [["Y", 0.333]]),
    }
    return result


def _plsc() -> list[dict[str, Any]]:
    run: dict[str, Any] = dict(sample_result())
    boot: dict[str, Any] = dict(sample_result())
    tables = dict(sample_result()["tables"])  # type: ignore[call-overload]
    versions = {"cSEM": "0.7.1", "seminr": "2.6.0"}
    run.update(result_id="c1", kind="pls.plsc", r_packages=versions)
    run["tables"] = {
        f"plsc_{name}": tables[name] for name in ("outer_loadings", "reliability", "r_squared")
    }
    boot.update(result_id="c2", kind="pls.plsc_bootstrap", r_packages=versions)
    boot["tables"] = {"plsc_boot_path_coefficients": tables["boot_path_coefficients"]}
    return [boot, run]


@pytest.mark.parametrize("language", ["id", "en"])
def test_cb_chapter_has_cb_numbers(language: str) -> None:
    out = generate_narrative([_cb()], language=language)
    text = out["text"]
    assert "lavaan" in text
    assert "seminr" not in text
    assert "PLS-SEM" not in text
    sep = "," if language == "id" else "."
    for number in ("0956", "0086", "0856", "0644", "0733", "0577", "0333"):
        assert f"{number[0]}{sep}{number[1:]}" in text
    assert len(out["spans"]) >= 8


@pytest.mark.parametrize("language", ["id", "en"])
def test_plsc_chapter_has_plsc_numbers(language: str) -> None:
    out = generate_narrative(_plsc(), language=language)
    assert "cSEM" in out["text"]
    assert "PLSc" in out["text"]
    sep = "," if language == "id" else "."
    for number in ("880", "710", "560", "510"):
        assert f"0{sep}{number}" in out["text"]
    assert all(s["table"].startswith("plsc_") for s in out["spans"])


def test_pls_stays_the_main_text_next_to_cb() -> None:
    text = generate_narrative([_cb(), dict(sample_result())], language="id")["text"]
    assert "seminr" in text
    assert "lavaan" in text
    assert "0,560" in text
    assert "0,956" in text


def test_plsc_and_cb_have_quality_checks() -> None:
    assert evaluate_result(_plsc()[1])["summary"]["pass"] > 0
    cb = evaluate_result(_cb())
    assert "cb_reliability" in cb["tables"]
    assert "cb_htmt" in cb["tables"]
