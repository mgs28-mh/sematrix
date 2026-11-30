"""Moderation (two-stage) against SmartPLS 4, Primer 3e chapter 7 (docs/04, ADR-030).

Extended model plus SC (switch_1..switch_4) moderating CUSA -> CUSL. The simple effect SC -> CUSL
is not drawn: the orchestrator adds it, as SmartPLS does.
"""

from __future__ import annotations

from pathlib import Path
from typing import Any

import pandas as pd
import pytest
from conftest import CORE_PATHS, DRIVER_PATHS, FORMATIVE, REFLECTIVE, lookup

from sematrix.analysis import run_pls, run_pls_bootstrap, run_pls_predict
from sematrix.errors import ModelError, SematrixError
from sematrix.jobs.rworker_client import RWorker
from sematrix.model.spec import ModelSpec
from sematrix.model.validate import validate_pls
from sematrix.settings import BootstrapSettings

pytestmark = pytest.mark.literature

TOL = 0.0005 + 1e-9
SC = {"id": "SC", "indicators": [f"switch_{i}" for i in range(1, 5)], "mode": "reflective"}


def moderated(method: str = "two_stage") -> ModelSpec:
    return ModelSpec.from_dict(
        {
            "constructs": FORMATIVE + REFLECTIVE + [SC],
            "paths": DRIVER_PATHS + CORE_PATHS,
            "moderations": [
                {"id": "M1", "moderator": "SC", "path": ["CUSA", "CUSL"], "method": method}
            ],
        }
    )


@pytest.fixture(scope="module")
def result(
    worker: RWorker, corp_rep: pd.DataFrame, tmp_path_factory: pytest.TempPathFactory
) -> dict[str, Any]:
    return run_pls(worker, corp_rep, moderated(), tmp_dir=tmp_path_factory.mktemp("mod"))


def test_two_stage_matches_smartpls(result: dict[str, Any], primer3e: dict[str, Any]) -> None:
    ref = primer3e["moderation"]
    path = lambda a, b: lookup(result, "path_coefficients", **{"from": a, "to": b})  # noqa: E731
    assert path("CUSA x SC", "CUSL") == pytest.approx(ref["paths"]["CUSA*SC->CUSL"], abs=TOL)
    assert path("CUSA", "CUSL") == pytest.approx(ref["paths"]["CUSA->CUSL"], abs=TOL)
    assert lookup(result, "reliability", "ave", construct="SC") == pytest.approx(
        ref["sc"]["ave"], abs=TOL
    )
    assert lookup(result, "reliability", "rho_a", construct="SC") == pytest.approx(
        ref["sc"]["rho_a"], abs=TOL
    )
    # The simple effect was added automatically.
    path("SC", "CUSL")


def test_simple_slopes(result: dict[str, Any]) -> None:
    """slope(w) = b_CUSA + b_interaction * w (Hair et al., 2022, ch. 7)."""
    b_iv = lookup(result, "path_coefficients", **{"from": "CUSA", "to": "CUSL"})
    b_int = lookup(result, "path_coefficients", **{"from": "CUSA x SC", "to": "CUSL"})
    tbl = result["tables"]["simple_slopes"]
    rows = [dict(zip(tbl["columns"], r, strict=True)) for r in tbl["data"]]
    assert [r["level"] for r in rows] == [-1, 0, 1]
    for r in rows:
        assert (r["moderator"], r["iv"], r["dv"]) == ("SC", "CUSA", "CUSL")
        assert r["slope"] == pytest.approx(b_iv + b_int * r["level"], abs=1e-12)


@pytest.mark.parametrize("method", ["product_indicator", "orthogonal"])
def test_other_methods_run(
    worker: RWorker, corp_rep: pd.DataFrame, tmp_path: Path, method: str
) -> None:
    res = run_pls(worker, corp_rep, moderated(method), tmp_dir=tmp_path)
    value = lookup(res, "path_coefficients", **{"from": "CUSA x SC", "to": "CUSL"})
    assert -0.2 < value < 0  # same sign and size class as two-stage
    if method == "product_indicator":
        names = res["tables"]["cross_loadings"]["index"]
        assert any(" x " in n for n in names)  # product indicators mapped back to names


def test_bootstrap_with_moderation_matches_printed_p(
    worker: RWorker, corp_rep: pd.DataFrame, tmp_path: Path, primer3e: dict[str, Any]
) -> None:
    """Primer 3e: p = 0.024 for the interaction (5000 subsamples, own seed). Different resamples
    give a slightly different p, so only the decision and a band around it are checked."""
    boot = run_pls_bootstrap(
        worker, corp_rep, moderated(), boot=BootstrapSettings(nboot=1000), tmp_dir=tmp_path
    )
    p = lookup(boot, "boot_path_coefficients", "p", **{"from": "CUSA x SC", "to": "CUSL"})
    assert p < 0.05 and abs(p - primer3e["moderation"]["interaction_p"]) < 0.02


def test_predict_is_refused(worker: RWorker, corp_rep: pd.DataFrame, tmp_path: Path) -> None:
    with pytest.raises(SematrixError) as info:
        run_pls_predict(worker, corp_rep, moderated(), tmp_dir=tmp_path)
    assert info.value.code == "MODEL_UNSUPPORTED"


@pytest.mark.parametrize(
    "moderation",
    [
        {"moderator": "SC", "path": ["CUSA", "COMP"]},  # no such path
        {"moderator": "CUSA", "path": ["CUSA", "CUSL"]},  # moderator is the iv
        {"moderator": "XX", "path": ["CUSA", "CUSL"]},  # unknown construct
        {"moderator": "SC", "path": ["CUSA", "CUSL"], "method": "nonsense"},
    ],
)
def test_invalid_moderations(moderation: dict[str, Any]) -> None:
    spec = ModelSpec.from_dict(
        {
            "constructs": FORMATIVE + REFLECTIVE + [SC],
            "paths": DRIVER_PATHS + CORE_PATHS,
            "moderations": [moderation],
        }
    )
    with pytest.raises(ModelError):
        validate_pls(spec)


def test_bca_interval_close_to_smartpls(
    worker: RWorker, corp_rep: pd.DataFrame, tmp_path: Path, primer3e: dict[str, Any]
) -> None:
    """Primer 3e prints the bias-corrected 95 % CI of CUSA x SC -> CUSL as [-0.134, -0.010]
    (SmartPLS 4, 5000 subsamples, its own resamples). Our resamples differ, so the bounds are
    compared with a Monte Carlo band of 0.015 and the decision (0 outside the CI) must match."""
    boot = run_pls_bootstrap(
        worker, corp_rep, moderated(), boot=BootstrapSettings(nboot=5000, ci="bca"),
        tmp_dir=tmp_path,
    )
    keys = {"from": "CUSA x SC", "to": "CUSL"}
    lo = lookup(boot, "boot_path_coefficients_bca", "ci_lo", **keys)
    hi = lookup(boot, "boot_path_coefficients_bca", "ci_hi", **keys)
    ref_lo, ref_hi = primer3e["moderation"]["interaction_ci_bc"]
    assert hi < 0
    assert lo == pytest.approx(ref_lo, abs=0.015)
    assert hi == pytest.approx(ref_hi, abs=0.015)
