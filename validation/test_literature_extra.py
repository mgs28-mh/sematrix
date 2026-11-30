"""Printed references for tables that were r_only (W5.8, ADR-030, ADR-055)."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import pandas as pd
import pytest

from sematrix.analysis import run_cb_invariance, run_pls, run_pls_redundancy
from sematrix.jobs.rworker_client import RWorker
from sematrix.model.spec import ModelSpec

pytestmark = pytest.mark.literature

HERE = Path(__file__).parent
HALF_DIGIT = 0.0005 + 1e-9  # SmartPLS prints 3 decimals


def _printed(name: str) -> dict[str, Any]:
    path = HERE / "expected" / "literature" / name
    return json.loads(path.read_text(encoding="utf-8"))


@pytest.fixture(scope="module")
def printed() -> dict[str, Any]:
    return _printed("smartpls_primer3e_extra.json")


@pytest.fixture(scope="module")
def extended(worker: RWorker, corp_rep: pd.DataFrame, extended_model: ModelSpec) -> dict[str, Any]:
    return run_pls(worker, corp_rep, extended_model)


@pytest.mark.parametrize(("table", "column"), [("vif_inner", "vif"), ("effects_total", "value")])
def test_matches_every_printed_cell(
    extended: dict[str, Any], printed: dict[str, Any], table: str, column: str
) -> None:
    tbl = extended["tables"][table]
    at = tbl["columns"].index(column)
    ours = {(row[0], row[1]): row[at] for row in tbl["data"]}
    off = [
        (source, target, value, ours.get((source, target)))
        for source, target, value in printed[table]["cells"]
        if (source, target) not in ours or abs(ours[(source, target)] - value) > HALF_DIGIT
    ]
    assert off == []


def test_redundancy_matches_smartpls(
    worker: RWorker, corp_rep: pd.DataFrame, printed: dict[str, Any]
) -> None:
    cells = printed["redundancy"]["cells"]
    pairs = [
        {
            "construct": c["construct"],
            "indicators": [f"{c['construct'].lower()}_{i}" for i in range(1, c["items"] + 1)],
            "global_item": c["global_item"],
        }
        for c in cells
    ]
    tbl = run_pls_redundancy(worker, corp_rep, pairs)["tables"]["redundancy_analysis"]
    rows = {row[0]: dict(zip(tbl["columns"], row, strict=True)) for row in tbl["data"]}
    off = []
    for cell in cells:
        row = rows[cell["construct"]]
        # The table has the path only; the printed R2 is its square.
        if abs(row["path_coef"] - cell["path"]) > HALF_DIGIT:
            off.append((cell["construct"], cell["path"], row["path_coef"]))
    assert off == []


def test_invariance_matches_the_lavaan_tutorial(worker: RWorker) -> None:
    data = pd.read_csv(HERE / "datasets" / "hs1939.csv")
    constructs = [
        {"id": name, "indicators": [f"x{i}" for i in items], "mode": "reflective"}
        for name, items in (("visual", (1, 2, 3)), ("textual", (4, 5, 6)), ("speed", (7, 8, 9)))
    ]
    groups = {"variable": "school", "levels": ["Pasteur", "Grant-White"]}
    spec = ModelSpec.from_dict({"constructs": constructs, "paths": [], "groups": groups})
    tbl = run_cb_invariance(worker, data, spec)["tables"]["cb_invariance"]
    rows = {row[0]: dict(zip(tbl["columns"], row, strict=True)) for row in tbl["data"]}
    for step in _printed("lavaan_groups.json")["steps"]:
        row = rows[step["step"]]
        assert row["df"] == step["df"]
        assert row["chisq"] == pytest.approx(step["chisq"], abs=0.005 + 1e-9)
        if "delta_chisq" in step:
            assert row["delta_df"] == step["delta_df"]
            assert row["delta_chisq"] == pytest.approx(step["delta_chisq"], abs=HALF_DIGIT)
            assert row["delta_p"] == pytest.approx(step["delta_p"], rel=0.001)
