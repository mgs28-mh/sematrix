"""CB-SEM and measurement invariance via lavaan (ADR-028)."""

from __future__ import annotations

from pathlib import Path

import pandas as pd

from semora.analysis import run_cb_invariance, run_cb_sem
from semora.jobs.rworker_client import RWorker
from semora.model.spec import ModelSpec
from semora.settings import CbSettings

SPEC_CB = {
    "paradigm": "cb",
    "constructs": [
        {"id": "COMP", "indicators": ["comp_1", "comp_2", "comp_3"]},
        {"id": "LIKE", "indicators": ["like_1", "like_2", "like_3"]},
        {"id": "CUSL", "indicators": ["cusl_1", "cusl_2", "cusl_3"]},
    ],
    "paths": [
        {"from": "COMP", "to": "LIKE"},
        {"from": "LIKE", "to": "CUSL"},
        {"from": "COMP", "to": "CUSL"},
    ],
}


def test_cb_sem_and_auto_mediation(
    worker: RWorker, corp_rep: pd.DataFrame, tmp_path: Path
) -> None:
    spec = ModelSpec.from_dict(SPEC_CB)
    res = run_cb_sem(worker, corp_rep, spec, CbSettings(estimator="ML"), tmp_dir=tmp_path)
    assert res["converged"] is True
    for name in (
        "cb_fit_measures",
        "cb_loadings",
        "cb_reliability",
        "cb_htmt",
        "cb_paths",
        "cb_defined",
        "cb_r2",
        "cb_mi",
        "cb_residuals",
    ):
        assert name in res["tables"]
    assert len(res["tables"]["cb_defined"]["data"]) == 1


def test_cb_invariance_configural_metric_scalar(
    worker: RWorker, corp_rep: pd.DataFrame, tmp_path: Path
) -> None:
    spec = ModelSpec.from_dict(
        {
            **SPEC_CB,
            "paths": [],
            "groups": {"variable": "servicetype", "levels": ["1", "2"]},
        }
    )
    res = run_cb_invariance(worker, corp_rep, spec, CbSettings(estimator="ML"), tmp_dir=tmp_path)
    rows = res["tables"]["cb_invariance"]["data"]
    assert [r[0] for r in rows] == ["Configural", "Metric", "Scalar"]
