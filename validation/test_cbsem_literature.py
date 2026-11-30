"""CB-SEM numbers against the values printed for lavaan (Rosseel 2012, lavaan tutorial).

Holzinger & Swineford (1939) three-factor CFA and its measurement invariance across schools.
Expected values: validation/expected/literature/lavaan_hs1939.json.
"""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import pandas as pd
import pytest
from conftest import lookup

from sematrix.analysis import run_cb_invariance, run_cb_sem
from sematrix.jobs.rworker_client import RWorker
from sematrix.model.spec import ModelSpec
from sematrix.settings import CbSettings

HERE = Path(__file__).parent
EXPECTED: dict[str, Any] = json.loads(
    (HERE / "expected" / "literature" / "lavaan_hs1939.json").read_text(encoding="utf-8")
)
CONSTRUCTS = [
    {"id": name, "indicators": items, "mode": "reflective"}
    for name, items in EXPECTED["model"].items()
]

pytestmark = pytest.mark.literature


@pytest.fixture(scope="module")
def hs1939() -> pd.DataFrame:
    return pd.read_csv(HERE / "datasets" / "hs1939.csv")


def _fit(result: dict[str, Any]) -> dict[str, float]:
    return {row[0]: row[1] for row in result["tables"]["cb_fit_measures"]["data"]}


def test_cfa_ml_matches_lavaan_tutorial(
    worker: RWorker, hs1939: pd.DataFrame, tmp_path: Path
) -> None:
    spec = ModelSpec.from_dict({"paradigm": "cb", "constructs": CONSTRUCTS, "paths": []})
    # Default settings (missing = "fiml"): complete data must still give the plain ML numbers.
    res = run_cb_sem(worker, hs1939, spec, CbSettings(estimator="ML"), tmp_dir=tmp_path)
    assert res["converged"] is True
    assert res["n"] == 301
    assert res["run_info"]["missing"] == "listwise"
    fit = _fit(res)
    for name, value in EXPECTED["cfa_ml"]["fit"].items():
        assert fit[name] == pytest.approx(value, abs=0.0015), name
    for item, exp in EXPECTED["cfa_ml"]["loadings"].items():
        for col, value in exp.items():
            got = lookup(res, "cb_loadings", col, indicator=item)
            assert got == pytest.approx(value, abs=0.0015), f"{item} {col}"


def test_missing_values_switch_to_fiml(
    worker: RWorker, hs1939: pd.DataFrame, tmp_path: Path
) -> None:
    data = hs1939.copy()
    data.loc[0, "x1"] = float("nan")
    spec = ModelSpec.from_dict({"paradigm": "cb", "constructs": CONSTRUCTS, "paths": []})
    res = run_cb_sem(worker, data, spec, CbSettings(estimator="ML"), tmp_dir=tmp_path)
    assert res["run_info"]["missing"] == "fiml"
    assert res["n"] == 301  # FIML keeps the incomplete case


def test_mlr_reports_scaled_statistics(
    worker: RWorker, hs1939: pd.DataFrame, tmp_path: Path
) -> None:
    spec = ModelSpec.from_dict({"paradigm": "cb", "constructs": CONSTRUCTS, "paths": []})
    ml = _fit(run_cb_sem(worker, hs1939, spec, CbSettings(estimator="ML"), tmp_dir=tmp_path))
    mlr = _fit(run_cb_sem(worker, hs1939, spec, CbSettings(estimator="MLR"), tmp_dir=tmp_path))
    # Yuan-Bentler scaled chi-square differs from the ML statistic; SRMR does not depend on it.
    assert mlr["chisq"] != pytest.approx(ml["chisq"], abs=0.5)
    assert mlr["srmr"] == pytest.approx(ml["srmr"], abs=1e-9)
    assert mlr["df"] == pytest.approx(24)


def test_invariance_matches_lavaan_tutorial(
    worker: RWorker, hs1939: pd.DataFrame, tmp_path: Path
) -> None:
    spec = ModelSpec.from_dict(
        {
            "paradigm": "cb",
            "constructs": CONSTRUCTS,
            "paths": [],
            "groups": {"variable": "school", "levels": ["Pasteur", "Grant-White"]},
        }
    )
    res = run_cb_invariance(worker, hs1939, spec, CbSettings(estimator="ML"), tmp_dir=tmp_path)
    tbl = res["tables"]["cb_invariance"]
    cols = tbl["columns"]
    rows = {row[0]: dict(zip(cols, row, strict=True)) for row in tbl["data"]}
    assert list(rows) == ["Configural", "Metric", "Scalar"]
    for step, exp in EXPECTED["invariance_school"].items():
        for col, value in exp.items():
            assert rows[step][col] == pytest.approx(value, abs=0.0015), f"{step} {col}"
    assert rows["Configural"]["delta_chisq"] is None
