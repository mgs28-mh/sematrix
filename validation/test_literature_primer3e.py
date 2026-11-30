"""`pls.run` against SmartPLS 4 numbers printed in the Primer 3rd ed. case studies (ADR-030).

Tolerance is half of the last printed digit (docs/11-validation-testing.md). Known deviations
are listed in ADR-005 and encoded below so that any change in them is noticed.
"""

from __future__ import annotations

import math
from typing import Any

import pandas as pd
import pytest
from conftest import cell, lookup

from sematrix.analysis import run_pls
from sematrix.jobs.rworker_client import RWorker
from sematrix.model.spec import ModelSpec

pytestmark = pytest.mark.literature

TOL = 0.0005 + 1e-9
# ADR-005: attr_1 loading is 0.7544993, printed 0.755 (exactly on the rounding boundary).
BOUNDARY_TOL = {"attr_1": 0.00051}
# ADR-005: indirect effect ATTR -> CUSA is 0.0853, printed 0.086. Unexplained.
KNOWN_MISMATCH = {"ATTR->CUSA"}


def split(key: str) -> tuple[str, str]:
    source, target = key.split("->")
    return source, target


@pytest.fixture(scope="module")
def simple(
    worker: RWorker,
    corp_rep: pd.DataFrame,
    simple_model: ModelSpec,
    tmp_path_factory: pytest.TempPathFactory,
) -> dict[str, Any]:
    return run_pls(worker, corp_rep, simple_model, tmp_dir=tmp_path_factory.mktemp("simple"))


@pytest.fixture(scope="module")
def extended(
    worker: RWorker,
    corp_rep: pd.DataFrame,
    extended_model: ModelSpec,
    tmp_path_factory: pytest.TempPathFactory,
) -> dict[str, Any]:
    return run_pls(worker, corp_rep, extended_model, tmp_dir=tmp_path_factory.mktemp("extended"))


def test_run_metadata(simple: dict[str, Any]) -> None:
    assert simple["kind"] == "pls.run"
    assert simple["converged"] is True
    assert simple["n"] == 344
    assert simple["cells_replaced"] > 0
    assert simple["settings"] == {
        "weighting": "path",
        "max_iter": 3000,
        "stop": 1e-7,
        "missing": "mean_replacement",
    }
    assert simple["r_version"] and simple["r_packages"]["seminr"]


def test_simple_model_paths_and_r2(simple: dict[str, Any], primer3e: dict[str, Any]) -> None:
    ref = primer3e["simple_model"]
    for key, expected in ref["paths"].items():
        source, target = split(key)
        assert lookup(
            simple, "path_coefficients", **{"from": source, "to": target}
        ) == pytest.approx(expected, abs=TOL)
    for construct, expected in ref["r2"].items():
        assert lookup(simple, "r_squared", "r2", construct=construct) == pytest.approx(
            expected, abs=TOL
        )


def test_reflective_measurement(simple: dict[str, Any], primer3e: dict[str, Any]) -> None:
    ref = primer3e["reflective"]
    for indicator, expected in ref["loadings"].items():
        assert lookup(simple, "outer_loadings", indicator=indicator) == pytest.approx(
            expected, abs=TOL
        )
    for column in ("ave", "alpha", "rho_a", "rho_c"):
        for construct, expected in ref[column].items():
            assert lookup(simple, "reliability", column, construct=construct) == pytest.approx(
                expected, abs=TOL
            )
    for construct, expected in ref["sqrt_ave"].items():
        ave = lookup(simple, "reliability", "ave", construct=construct)
        assert math.sqrt(ave) == pytest.approx(expected, abs=TOL)
        assert cell(simple, "fornell_larcker", construct, construct) == pytest.approx(
            expected, abs=TOL
        )
    assert cell(simple, "htmt", "CUSA", "COMP") == pytest.approx(ref["htmt"]["CUSA-COMP"], abs=TOL)


def test_formative_measurement(extended: dict[str, Any], primer3e: dict[str, Any]) -> None:
    ref = primer3e["formative"]
    for indicator, (weight, loading, _t, _p) in ref["indicators"].items():
        assert lookup(extended, "outer_weights", indicator=indicator) == pytest.approx(
            weight, abs=TOL
        )
        tol = BOUNDARY_TOL.get(indicator, TOL)
        assert lookup(extended, "outer_loadings", indicator=indicator) == pytest.approx(
            loading, abs=tol
        )
    formative = {"QUAL", "PERF", "CSOR", "ATTR"}
    vif = extended["tables"]["vif_outer"]
    values = [row[2] for row in vif["data"] if row[1] in formative]
    assert max(values) == pytest.approx(ref["max_vif_indicator"], abs=TOL)


def test_structural_model(extended: dict[str, Any], primer3e: dict[str, Any]) -> None:
    ref = primer3e["extended_model"]
    for key, row in ref["paths"].items():
        source, target = split(key)
        assert lookup(
            extended, "path_coefficients", **{"from": source, "to": target}
        ) == pytest.approx(row[0], abs=TOL)
    for construct, expected in ref["r2"].items():
        assert lookup(extended, "r_squared", "r2", construct=construct) == pytest.approx(
            expected, abs=TOL
        )
    for key, expected in ref["f2"].items():
        source, target = split(key)
        assert lookup(extended, "f_squared", **{"from": source, "to": target}) == pytest.approx(
            expected, abs=TOL
        )
    assert lookup(extended, "model_selection", "bic", construct="CUSL") == pytest.approx(
        ref["bic"]["CUSL"], abs=TOL
    )


def test_indirect_effects(extended: dict[str, Any], primer3e: dict[str, Any]) -> None:
    for key, row in primer3e["extended_model"]["total_indirect"].items():
        source, target = split(key)
        value = lookup(extended, "effects_indirect_total", **{"from": source, "to": target})
        if key in KNOWN_MISMATCH:
            assert value == pytest.approx(0.0853152, abs=1e-6), (
                "ADR-005 deviation changed: review it"
            )
        else:
            assert value == pytest.approx(row[0], abs=TOL)


def test_model_fit_from_csem(simple: dict[str, Any], extended: dict[str, Any]) -> None:
    """cSEM model fit (r_only). cSEM re-estimates the same model; no ENGINE_MISMATCH may appear,
    and the saturated model never fits worse than the estimated one (SRMR, d_ULS, d_G)."""
    for result in (simple, extended):
        assert not [w for w in result["warnings"] if w["code"] == "ENGINE_MISMATCH"]
        tbl = result["tables"]["model_fit"]
        rows = {r[0]: dict(zip(tbl["columns"], r, strict=True)) for r in tbl["data"]}
        assert set(rows) == {"SRMR", "d_ULS", "d_G", "Chi-square", "NFI"}
        for name in ("SRMR", "d_ULS", "d_G"):
            assert 0 < rows[name]["saturated"] <= rows[name]["estimated"] + 1e-12
        assert 0 < rows["SRMR"]["estimated"] < 0.12
        assert rows["NFI"]["saturated"] is None and 0 < rows["NFI"]["estimated"] < 1
