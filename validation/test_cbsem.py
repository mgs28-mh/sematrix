"""CB-SEM and measurement invariance via lavaan (ADR-028)."""

from __future__ import annotations

from pathlib import Path

import pandas as pd

from sematrix.analysis import run_cb_invariance, run_cb_sem
from sematrix.jobs.rworker_client import RWorker
from sematrix.model.spec import ModelSpec
from sematrix.settings import CbSettings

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


def test_cb_sem_and_auto_mediation(worker: RWorker, corp_rep: pd.DataFrame, tmp_path: Path) -> None:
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
    effects = [row[1] for row in res["tables"]["cb_defined"]["data"]]
    assert effects == ["indirect", "total"]  # ADR-028: both are generated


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


def test_cb_wlsmv_ordered_uses_polychoric(
    worker: RWorker, corp_rep: pd.DataFrame, tmp_path: Path
) -> None:
    spec = ModelSpec.from_dict(SPEC_CB)
    data = corp_rep.dropna(subset=[i for c in SPEC_CB["constructs"] for i in c["indicators"]])
    cont = run_cb_sem(worker, data, spec, CbSettings(estimator="WLSMV"), tmp_dir=tmp_path)
    ordi = run_cb_sem(
        worker, data, spec, CbSettings(estimator="WLSMV", ordered=True), tmp_dir=tmp_path
    )
    assert ordi["converged"] is True
    assert ordi["settings"]["ordered"] is True
    chisq = {
        r["settings"]["ordered"]: r["tables"]["cb_fit_measures"]["data"][0][1] for r in (cont, ordi)
    }
    assert chisq[True] != chisq[False]
