"""Two-stage higher-order construct (docs/04) and latent variable correlations; status r_only.

No printed SmartPLS HOC case is available, so the numbers are compared with seminr called
directly in the same worker (adapter test, principle 2): REP = COMP + LIKE (two-stage, Mode A).
"""

from __future__ import annotations

from pathlib import Path
from typing import Any

import pandas as pd
import pytest
from conftest import lookup

from sematrix.analysis import run_pls, run_pls_bootstrap, run_pls_predict
from sematrix.errors import SematrixError
from sematrix.jobs.rworker_client import RWorker
from sematrix.model.spec import ModelSpec
from sematrix.settings import BootstrapSettings

pytestmark = pytest.mark.literature

SPEC = {
    "constructs": [
        {"id": "COMP", "indicators": ["comp_1", "comp_2", "comp_3"]},
        {"id": "LIKE", "indicators": ["like_1", "like_2", "like_3"]},
        {"id": "REP", "higher_order": {"children": ["COMP", "LIKE"], "method": "two_stage"}},
        {"id": "CUSA", "indicators": ["cusa"], "mode": "single_item"},
        {"id": "CUSL", "indicators": ["cusl_1", "cusl_2", "cusl_3"]},
    ],
    "paths": [
        {"from": "REP", "to": "CUSA"},
        {"from": "REP", "to": "CUSL"},
        {"from": "CUSA", "to": "CUSL"},
    ],
}
# seminr 2.6.0 on corp_rep (mean replacement), estimate_pls() with higher_composite(two_stage):
# printed by .cache/rtmp/hoc_try.R during development; three decimals.
DIRECT = {("REP", "CUSA"): 0.537, ("REP", "CUSL"): 0.319, ("CUSA", "CUSL"): 0.518}
DIMENSIONS = {"COMP": 0.880, "LIKE": 0.930}


@pytest.fixture(scope="module")
def result(
    worker: RWorker, corp_rep: pd.DataFrame, tmp_path_factory: pytest.TempPathFactory
) -> dict[str, Any]:
    return run_pls(
        worker, corp_rep, ModelSpec.from_dict(SPEC), tmp_dir=tmp_path_factory.mktemp("hoc")
    )


def test_hoc_paths_and_dimension_loadings(result: dict[str, Any]) -> None:
    for (a, b), value in DIRECT.items():
        assert lookup(result, "path_coefficients", **{"from": a, "to": b}) == pytest.approx(
            value, abs=0.0005
        )
    for dim, value in DIMENSIONS.items():
        assert lookup(result, "outer_loadings", indicator=dim, construct="REP") == pytest.approx(
            value, abs=0.0005
        )
    # Lower-order constructs keep their own indicators and reliability.
    assert lookup(result, "outer_loadings", indicator="comp_1", construct="COMP") > 0.7
    rel = {r[0] for r in result["tables"]["reliability"]["data"]}
    assert {"REP", "COMP", "LIKE"} <= rel
    assert result["tables"]["model_fit"]["data"] == []  # skipped for HOC models


def test_latent_correlations(result: dict[str, Any]) -> None:
    tbl = result["tables"]["latent_correlations"]
    assert tbl["index"] == tbl["columns"]
    i, j = tbl["index"].index("REP"), tbl["index"].index("CUSA")
    assert tbl["data"][i][i] == pytest.approx(1.0)
    assert tbl["data"][i][j] == pytest.approx(DIRECT[("REP", "CUSA")], abs=0.0005)  # one predictor


def test_hoc_bootstrap_and_bca(worker: RWorker, corp_rep: pd.DataFrame, tmp_path: Path) -> None:
    boot = run_pls_bootstrap(
        worker,
        corp_rep,
        ModelSpec.from_dict(SPEC),
        boot=BootstrapSettings(nboot=200, ci="bca"),
        tmp_dir=tmp_path,
    )
    for dim in DIMENSIONS:
        assert lookup(boot, "boot_outer_loadings", "stdev", indicator=dim, construct="REP") > 0
        assert lookup(boot, "boot_outer_loadings_bca", "ci_lo", indicator=dim, construct="REP") < 1
    with pytest.raises(SematrixError) as info:
        run_pls_predict(worker, corp_rep, ModelSpec.from_dict(SPEC), tmp_dir=tmp_path)
    assert info.value.code == "MODEL_UNSUPPORTED"
