"""HTMT2, Redundancy Analysis, and two-model CVPAT via cSEM (ADR-037)."""

from __future__ import annotations

from pathlib import Path

import pandas as pd

from sematrix.analysis import run_pls, run_pls_cvpat, run_pls_plsc, run_pls_redundancy
from sematrix.jobs.rworker_client import RWorker
from sematrix.model.spec import ModelSpec
from sematrix.settings import PredictSettings

SPEC_BASE = {
    "constructs": [
        {"id": "COMP", "indicators": ["comp_1", "comp_2", "comp_3"]},
        {"id": "LIKE", "indicators": ["like_1", "like_2", "like_3"]},
        {"id": "CUSA", "indicators": ["cusa"], "mode": "single_item"},
        {"id": "CUSL", "indicators": ["cusl_1", "cusl_2", "cusl_3"]},
    ],
    "paths": [
        {"from": "COMP", "to": "CUSA"},
        {"from": "LIKE", "to": "CUSA"},
        {"from": "COMP", "to": "CUSL"},
        {"from": "LIKE", "to": "CUSL"},
        {"from": "CUSA", "to": "CUSL"},
    ],
}

SPEC_ALT = {
    "constructs": SPEC_BASE["constructs"],
    "paths": [
        {"from": "COMP", "to": "CUSA"},
        {"from": "LIKE", "to": "CUSA"},
        {"from": "CUSA", "to": "CUSL"},
    ],
}


def test_htmt2_in_pls_and_plsc(worker: RWorker, corp_rep: pd.DataFrame, tmp_path: Path) -> None:
    spec = ModelSpec.from_dict(SPEC_BASE)
    pls = run_pls(worker, corp_rep, spec, tmp_dir=tmp_path)
    assert "htmt2" in pls["tables"]
    htmt2 = pls["tables"]["htmt2"]
    assert htmt2["kind"] == "matrix"
    assert "COMP" in htmt2["index"]

    plsc = run_pls_plsc(worker, corp_rep, spec, tmp_dir=tmp_path)
    assert "plsc_htmt2" in plsc["tables"]
    assert plsc["tables"]["plsc_htmt2"]["kind"] == "matrix"


def test_redundancy_analysis_qual(worker: RWorker, corp_rep: pd.DataFrame, tmp_path: Path) -> None:
    pairs = [
        {
            "construct": "QUAL",
            "indicators": [f"qual_{i}" for i in range(1, 9)],
            "global_item": "qual_global",
        }
    ]
    res = run_pls_redundancy(worker, corp_rep, pairs, tmp_dir=tmp_path)
    tbl = res["tables"]["redundancy_analysis"]
    assert len(tbl["data"]) == 1
    row = tbl["data"][0]
    assert row[0] == "QUAL"
    assert row[1] == "qual_global"
    assert row[2] > 0.7
    assert row[3] is True


def test_cvpat_two_models_deterministic(
    worker: RWorker, corp_rep: pd.DataFrame, tmp_path: Path
) -> None:
    s1 = ModelSpec.from_dict(SPEC_BASE)
    s2 = ModelSpec.from_dict(SPEC_ALT)
    pred = PredictSettings(folds=5, seed=1234)
    r1 = run_pls_cvpat(worker, corp_rep, s1, s2, predict=pred, tmp_dir=tmp_path)
    r2 = run_pls_cvpat(worker, corp_rep, s1, s2, predict=pred, tmp_dir=tmp_path)
    tbl = r1["tables"]["cvpat_comparison"]
    assert tbl["data"] == r2["tables"]["cvpat_comparison"]["data"]
    assert len(tbl["data"]) == 1
    assert isinstance(tbl["data"][0][1], float)
    assert isinstance(tbl["data"][0][3], float)


def test_lv_scores_keep_the_row_numbers_of_the_data(
    worker: RWorker, corp_rep: pd.DataFrame, tmp_path: Path
) -> None:
    """W5.4: one row per case, numbered as in the data file, also after casewise deletion."""
    from sematrix.settings import PlsSettings

    spec = ModelSpec.from_dict(SPEC_BASE)
    items = [i for c in SPEC_BASE["constructs"] for i in c["indicators"]]  # type: ignore[union-attr]
    data = corp_rep.copy()
    data.loc[[0, 4], "comp_1"] = float("nan")
    res = run_pls(worker, data, spec, PlsSettings(missing="casewise"), tmp_dir=tmp_path)
    scores = res["tables"]["lv_scores"]
    kept = [str(i + 1) for i in data.index if data.loc[i, items].notna().all()]
    assert scores["index"] == kept
    assert "1" not in scores["index"] and "5" not in scores["index"]
    assert scores["columns"] == ["COMP", "LIKE", "CUSA", "CUSL"]
    assert len(scores["data"]) == res["n"]
