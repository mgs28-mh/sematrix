"""Regression snapshots for every analysis kind (CLAUDE.md principle 4, W1.4).

Every numeric cell is compared within 1e-9 on Windows, where the snapshots are made, so any R
package or adapter drift fails immediately. On other platforms the tolerance is 1e-7 (ADR-061,
decided 2026-12-04): macOS gives polychoric correlations (lavaan::lavCor, iterative) up to 9.3e-9
away from Windows, identical on arm64 and x64; everything else matched within 1e-9.
To regenerate snapshots after an intentional change:
    SEMATRIX_UPDATE_SNAPSHOTS=1 .venv\\Scripts\\python -m pytest validation\\test_snapshots.py
"""

from __future__ import annotations

import json
import os
import sys
from pathlib import Path
from typing import Any

import pandas as pd
import pytest
from conftest import CORE_PATHS, REFLECTIVE

from sematrix.analysis import (
    run_cb_compare,
    run_cb_invariance,
    run_cb_sem,
    run_describe,
    run_pls,
    run_pls_bootstrap,
    run_pls_cvpat,
    run_pls_mga,
    run_pls_plsc,
    run_pls_plsc_bootstrap,
    run_pls_predict,
    run_pls_redundancy,
)
from sematrix.jobs.rworker_client import RWorker
from sematrix.model.spec import ModelSpec
from sematrix.settings import BootstrapSettings, CbSettings, PredictSettings

SNAPSHOT_DIR = Path(__file__).parent / "expected" / "snapshots"
# Snapshots come from Windows x64. Cross-platform tolerance: ADR-061, docs/22 M2.
TOLERANCE = 1e-9 if sys.platform == "win32" else 1e-7

ALT_PATHS = [
    {"from": "COMP", "to": "CUSA"},
    {"from": "LIKE", "to": "CUSA"},
    {"from": "CUSA", "to": "CUSL"},
]


def _canonical_tables(result: dict[str, Any]) -> dict[str, Any]:
    return {
        name: {
            "columns": tbl["columns"],
            "index": tbl.get("index"),
            "data": tbl["data"],
        }
        for name, tbl in sorted(result["tables"].items())
    }


def _assert_matches_snapshot(kind: str, result: dict[str, Any]) -> None:
    path = SNAPSHOT_DIR / f"{kind}.json"
    actual = _canonical_tables(result)
    if os.environ.get("SEMATRIX_UPDATE_SNAPSHOTS") == "1":
        SNAPSHOT_DIR.mkdir(parents=True, exist_ok=True)
        path.write_text(json.dumps(actual, indent=2) + "\n", encoding="utf-8")
        return

    assert path.is_file(), f"Missing snapshot: {path}"
    expected = json.loads(path.read_text(encoding="utf-8"))
    assert list(actual.keys()) == list(expected.keys())
    # Every differing number is listed, not only the first, with the largest difference.
    differing: list[tuple[str, float, Any, float]] = []
    for table_name, exp_tbl in expected.items():
        act_tbl = actual[table_name]
        assert act_tbl["columns"] == exp_tbl["columns"], table_name
        assert act_tbl["index"] == exp_tbl["index"], table_name
        assert len(act_tbl["data"]) == len(exp_tbl["data"]), table_name
        for r_idx, (act_row, exp_row) in enumerate(
            zip(act_tbl["data"], exp_tbl["data"], strict=True)
        ):
            assert len(act_row) == len(exp_row), f"{table_name}[{r_idx}]"
            for c_idx, (act_val, exp_val) in enumerate(zip(act_row, exp_row, strict=True)):
                cell = f"{table_name}[{r_idx}][{c_idx}]"
                # JSON writes 1.0 as 1, so an exact 1 on one machine is an int in the snapshot and
                # 0.999999999999997 on another (macOS arm64): compare every number as a number.
                if isinstance(exp_val, int | float) and not isinstance(exp_val, bool):
                    if act_val != pytest.approx(exp_val, abs=TOLERANCE, rel=TOLERANCE):
                        numeric = isinstance(act_val, int | float) and not isinstance(act_val, bool)
                        gap = abs(act_val - exp_val) if numeric else float("inf")
                        differing.append((cell, exp_val, act_val, gap))
                else:
                    assert act_val == exp_val, cell
    if differing:
        differing.sort(key=lambda d: -d[3])
        lines = [f"  {c}: expected {e!r}, got {a!r} (|diff| {g:.3g})" for c, e, a, g in differing]
        shown = "\n".join(lines[:40]) + ("\n  ..." if len(lines) > 40 else "")
        pytest.fail(
            f"{kind}: {len(differing)} numbers differ beyond {TOLERANCE:g}, largest |diff| "
            f"{differing[0][3]:.3g}\n{shown}",
            pytrace=False,
        )


def _run_case(
    kind: str,
    worker: RWorker,
    corp_rep: pd.DataFrame,
    simple_model: ModelSpec,
    tmp_path: Path,
) -> dict[str, Any]:
    if kind == "pls.run":
        return run_pls(worker, corp_rep, simple_model, tmp_dir=tmp_path)
    if kind == "pls.bootstrap":
        return run_pls_bootstrap(
            worker,
            corp_rep,
            simple_model,
            boot=BootstrapSettings(nboot=20, seed=1234, ci="bca", max_chunks=1),
            tmp_dir=tmp_path,
        )
    if kind == "pls.predict":
        return run_pls_predict(
            worker,
            corp_rep,
            simple_model,
            predict=PredictSettings(folds=5, reps=2, seed=1234),
            tmp_dir=tmp_path,
        )
    if kind == "pls.plsc":
        return run_pls_plsc(worker, corp_rep, simple_model, tmp_dir=tmp_path)
    if kind == "pls.plsc_bootstrap":
        return run_pls_plsc_bootstrap(
            worker,
            corp_rep,
            simple_model,
            boot=BootstrapSettings(nboot=20, seed=1234, max_chunks=1),
            tmp_dir=tmp_path,
        )
    if kind == "pls.mga":
        grouped = ModelSpec.from_dict(
            {
                "constructs": REFLECTIVE,
                "paths": CORE_PATHS,
                "groups": {"variable": "servicetype", "levels": ["1", "2"]},
            }
        )
        return run_pls_mga(
            worker,
            corp_rep,
            grouped,
            boot=BootstrapSettings(nboot=20, seed=1234, max_chunks=1),
            tmp_dir=tmp_path,
        )
    if kind == "pls.redundancy":
        pairs = [
            {
                "construct": "QUAL",
                "indicators": [f"qual_{i}" for i in range(1, 9)],
                "global_item": "qual_global",
            }
        ]
        return run_pls_redundancy(worker, corp_rep, pairs, tmp_dir=tmp_path)
    if kind == "pls.cvpat":
        alt_model = ModelSpec.from_dict(
            {
                "constructs": REFLECTIVE,
                "paths": ALT_PATHS,
            }
        )
        return run_pls_cvpat(
            worker,
            corp_rep,
            simple_model,
            alt_model,
            predict=PredictSettings(folds=5, reps=1, seed=1234),
            tmp_dir=tmp_path,
        )
    if kind == "cb.run":
        return run_cb_sem(worker, corp_rep, simple_model, CbSettings(), tmp_dir=tmp_path)
    if kind == "cb.invariance":
        grouped = ModelSpec.from_dict(
            {
                "constructs": [c for c in REFLECTIVE if c["id"] != "CUSA"],
                "paths": [],
                "groups": {"variable": "servicetype", "levels": ["1", "2"]},
            }
        )
        return run_cb_invariance(worker, corp_rep, grouped, CbSettings(), tmp_dir=tmp_path)
    if kind == "cb.compare":
        freed = ModelSpec.from_dict(
            {
                "constructs": REFLECTIVE,
                "paths": CORE_PATHS,
                "covariances": [{"a": "comp_1", "b": "comp_2"}],
            }
        )
        return run_cb_compare(worker, corp_rep, simple_model, freed, tmp_dir=tmp_path)
    if kind == "data.describe":
        return run_describe(
            worker,
            corp_rep,
            columns=["comp_1", "comp_2", "comp_3", "cusa"],
            tmp_dir=tmp_path,
        )
    raise ValueError(f"Unknown analysis kind: {kind}")


ANALYSIS_KINDS = [
    "pls.run",
    "pls.bootstrap",
    "pls.predict",
    "pls.plsc",
    "pls.plsc_bootstrap",
    "pls.mga",
    "pls.redundancy",
    "pls.cvpat",
    "cb.run",
    "cb.invariance",
    "cb.compare",
    "data.describe",
]


@pytest.mark.parametrize("kind", ANALYSIS_KINDS)
def test_analysis_matches_snapshot(
    kind: str,
    worker: RWorker,
    corp_rep: pd.DataFrame,
    simple_model: ModelSpec,
    tmp_path: Path,
) -> None:
    result = _run_case(kind, worker, corp_rep, simple_model, tmp_path)
    _assert_matches_snapshot(kind, result)
