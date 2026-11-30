"""CB-SEM with the LISREL conventions against a LISREL 8.80 printout (ADR-057).

Expected values: validation/expected/literature/lisrel_semmm.json. The data reproduce the
covariance matrix LISREL printed, rounded to two decimals, so the tolerances cover that
rounding: estimates 0.01, SE 0.002, t 1 %, chi-square 1.0. On the unrounded data lavaan gave
LISREL's numbers exactly (ADR-057).
"""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import pandas as pd
import pytest

from sematrix.analysis import run_cb_sem
from sematrix.jobs.rworker_client import RWorker
from sematrix.model.spec import ModelSpec
from sematrix.settings import CbSettings

HERE = Path(__file__).parent
EXPECTED: dict[str, Any] = json.loads(
    (HERE / "expected" / "literature" / "lisrel_semmm.json").read_text(encoding="utf-8")
)
SPEC = {
    "paradigm": "cb",
    "constructs": [
        {"id": name, "indicators": items, "mode": "reflective"}
        for name, items in EXPECTED["model"]["constructs"].items()
    ],
    "paths": [{"from": a, "to": b} for a, b in EXPECTED["model"]["paths"]],
}
LISREL = CbSettings(estimator="ML", missing="listwise", likelihood="wishart", lisrel=True)

pytestmark = pytest.mark.literature


@pytest.fixture(scope="module")
def result(worker: RWorker, tmp_path_factory: pytest.TempPathFactory) -> dict[str, Any]:
    data = pd.read_csv(HERE / "datasets" / "lisrel_semmm.csv")
    return run_cb_sem(
        worker, data, ModelSpec.from_dict(SPEC), LISREL, tmp_dir=tmp_path_factory.mktemp("lisrel")
    )


def _rows(result: dict[str, Any], table: str) -> list[dict[str, Any]]:
    tbl = result["tables"][table]
    return [dict(zip(tbl["columns"], row, strict=True)) for row in tbl["data"]]


def _check(got: dict[str, Any], expected: dict[str, Any], label: str) -> None:
    assert got["std_lv"] == pytest.approx(expected["std_lv"], abs=0.01), f"{label} std_lv"
    if expected["z"] is None:
        # The scaling loading: fixed, so LISREL prints neither SE nor t.
        assert got["z"] is None and got["se_lv"] is None, label
        return
    assert got["z"] == pytest.approx(expected["z"], rel=0.01), f"{label} t"
    assert got["se_lv"] == pytest.approx(expected["se_lv"], abs=0.002), f"{label} SE"


def test_loadings_match_lisrel(result: dict[str, Any]) -> None:
    rows = {row["indicator"]: row for row in _rows(result, "cb_loadings")}
    for item, expected in EXPECTED["loadings"].items():
        _check(rows[item], expected, item)


def test_structural_paths_and_r2_match_lisrel(result: dict[str, Any]) -> None:
    rows = {f"{row['from']}>{row['to']}": row for row in _rows(result, "cb_paths")}
    assert set(rows) == set(EXPECTED["paths"])
    for key, expected in EXPECTED["paths"].items():
        _check(rows[key], expected, key)
    r2 = {row["construct"]: row["r2"] for row in _rows(result, "cb_r2")}
    for construct, value in EXPECTED["r2"].items():
        assert r2[construct] == pytest.approx(value, abs=0.006), construct


def test_fit_matches_lisrel(result: dict[str, Any]) -> None:
    assert result["n"] == 600
    fit = {row["measure"]: row["value"] for row in _rows(result, "cb_fit_measures")}
    expected = EXPECTED["fit"]
    assert fit["chisq"] == pytest.approx(expected["chisq"], abs=1.0)
    assert fit["df"] == expected["df"]
    assert fit["rmsea.ci.upper"] == pytest.approx(expected["rmsea.ci.upper"], abs=0.001)
    for name in ("rmsea", "srmr", "gfi", "agfi", "cfi"):
        assert fit[name] == pytest.approx(expected[name], abs=0.005), name


def test_wishart_is_normal_chi_square_times_n_minus_one_over_n(
    worker: RWorker, result: dict[str, Any], tmp_path: Path
) -> None:
    """Same fit, other divisor: chi-square(Wishart) = chi-square(normal) * (N - 1) / N."""
    data = pd.read_csv(HERE / "datasets" / "lisrel_semmm.csv")
    normal = run_cb_sem(
        worker,
        data,
        ModelSpec.from_dict(SPEC),
        CbSettings(estimator="ML", missing="listwise", lisrel=True),
        tmp_dir=tmp_path,
    )

    def chisq(res: dict[str, Any]) -> float:
        return next(r["value"] for r in _rows(res, "cb_fit_measures") if r["measure"] == "chisq")

    assert chisq(result) == pytest.approx(chisq(normal) * 599 / 600, rel=1e-6)
    # The parameterization does not change the completely standardized solution.
    std = {r["indicator"]: r["std_all"] for r in _rows(normal, "cb_loadings")}
    marker = run_cb_sem(
        worker, data, ModelSpec.from_dict(SPEC), CbSettings(estimator="ML"), tmp_dir=tmp_path
    )
    for row in _rows(marker, "cb_loadings"):
        assert row["std_all"] == pytest.approx(std[row["indicator"]], abs=1e-6)


def test_simplis_input_gives_the_reference_model() -> None:
    """The Relationships block LISREL echoed reads back as the model above (ADR-058)."""
    from sematrix.model.simplis import parse_simplis

    text = "Latent Variables  RC SK NB RD NS KP\nRelationships\n" + "\n".join(
        [
            f"{items[0]}-{items[-1]} = {name}"
            for name, items in EXPECTED["model"]["constructs"].items()
        ]
        + ["RC = RD", "SK = RD RC", "NB = RC SK"]
    )
    spec = parse_simplis(text)
    reference = ModelSpec.from_dict(SPEC)
    assert {(c.id, c.indicators) for c in spec.constructs} == {
        (c.id, c.indicators) for c in reference.constructs
    }
    assert set(spec.paths) == set(reference.paths)
