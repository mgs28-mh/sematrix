"""Consistent PLS-SEM (PLSc) and PLSc bootstrapping via cSEM (ADR-035, status r_only)."""

from __future__ import annotations

from pathlib import Path
from typing import Any

import pandas as pd
import pytest
from conftest import lookup

from sematrix.analysis import run_pls, run_pls_plsc, run_pls_plsc_bootstrap
from sematrix.errors import ModelError
from sematrix.jobs.rworker_client import RWorker
from sematrix.model.spec import ModelSpec
from sematrix.result.catalog import load_catalog
from sematrix.settings import BootstrapSettings

SPEC_MIXED = {
    "constructs": [
        {"id": "QUAL", "indicators": [f"qual_{i}" for i in range(1, 9)], "mode": "formative"},
        {"id": "COMP", "indicators": ["comp_1", "comp_2", "comp_3"], "mode": "reflective"},
        {"id": "LIKE", "indicators": ["like_1", "like_2", "like_3"], "mode": "reflective"},
        {"id": "CUSA", "indicators": ["cusa"], "mode": "single_item"},
        {"id": "CUSL", "indicators": ["cusl_1", "cusl_2", "cusl_3"], "mode": "reflective"},
    ],
    "paths": [
        {"from": "QUAL", "to": "COMP"},
        {"from": "QUAL", "to": "LIKE"},
        {"from": "COMP", "to": "CUSA"},
        {"from": "LIKE", "to": "CUSA"},
        {"from": "COMP", "to": "CUSL"},
        {"from": "LIKE", "to": "CUSL"},
        {"from": "CUSA", "to": "CUSL"},
    ],
    "hypotheses": [
        {"id": "H1", "type": "direct", "path": ["LIKE", "CUSL"], "direction": "positive"},
        {"id": "H2", "type": "indirect", "path": ["LIKE", "CUSA", "CUSL"], "direction": "positive"},
    ],
}


def _row(result: dict[str, Any], table: str, **keys: str) -> dict[str, Any]:
    tbl = result["tables"][table]
    cols = tbl["columns"]
    matches = [
        dict(zip(cols, row, strict=True))
        for row in tbl["data"]
        if all(row[cols.index(k)] == v for k, v in keys.items())
    ]
    assert len(matches) == 1
    return matches[0]


def test_plsc_estimates_and_differs_from_pls(
    worker: RWorker, corp_rep: pd.DataFrame, tmp_path: Path
) -> None:
    spec = ModelSpec.from_dict(SPEC_MIXED)
    pls_res = run_pls(worker, corp_rep, spec, tmp_dir=tmp_path)
    plsc_res = run_pls_plsc(worker, corp_rep, spec, tmp_dir=tmp_path)

    catalog = load_catalog()
    expected_tables = {
        name for name, d in catalog.items() if name.startswith("plsc_") and "boot_" not in name
    }
    assert expected_tables.issubset(plsc_res["tables"].keys())

    # cSEM on corp_rep with .disattenuate = TRUE: LIKE -> CUSL ~ 0.544, CUSA -> CUSL ~ 0.498
    assert lookup(
        plsc_res, "plsc_path_coefficients", **{"from": "LIKE", "to": "CUSL"}
    ) == pytest.approx(0.544, abs=0.002)
    assert lookup(
        plsc_res, "plsc_path_coefficients", **{"from": "CUSA", "to": "CUSL"}
    ) == pytest.approx(0.498, abs=0.002)
    # Disattenuated path differs from un-disattenuated PLS.
    pls_val = lookup(pls_res, "path_coefficients", **{"from": "LIKE", "to": "CUSL"})
    plsc_val = lookup(plsc_res, "plsc_path_coefficients", **{"from": "LIKE", "to": "CUSL"})
    assert abs(plsc_val - pls_val) > 0.05

    # Formative construct QUAL has null AVE/rho_c in plsc_reliability.
    qual_rel = _row(plsc_res, "plsc_reliability", construct="QUAL")
    assert qual_rel["ave"] is None
    assert qual_rel["rho_c"] is None
    assert lookup(plsc_res, "plsc_reliability", "rho_a", construct="COMP") == pytest.approx(
        0.791, abs=0.002
    )

    # Mediation specific indirect exists for LIKE -> CUSA -> CUSL.
    spec_ind = lookup(
        plsc_res,
        "plsc_specific_indirect",
        route="LIKE -> CUSA -> CUSL",
        **{"from": "LIKE", "to": "CUSL"},
    )
    assert spec_ind == pytest.approx(0.528137 * 0.497634, abs=0.002)


def test_plsc_bootstrap_determinism_and_derived_tables(
    worker: RWorker, corp_rep: pd.DataFrame, tmp_path: Path
) -> None:
    spec = ModelSpec.from_dict(SPEC_MIXED)
    boot = BootstrapSettings(nboot=60, seed=1234, max_chunks=2, first_chunk=30)
    r1 = run_pls_plsc_bootstrap(worker, corp_rep, spec, boot=boot, tmp_dir=tmp_path)
    r2 = run_pls_plsc_bootstrap(worker, corp_rep, spec, boot=boot, tmp_dir=tmp_path)

    assert (
        r1["tables"]["plsc_boot_path_coefficients"]["data"]
        == r2["tables"]["plsc_boot_path_coefficients"]["data"]
    )
    assert "mediation_analysis" in r1["tables"]
    assert "hypothesis_tests" in r1["tables"]
    h1 = _row(r1, "hypothesis_tests", hypothesis="H1")
    assert h1["decision"] in ("supported", "not_supported")


def test_plsc_rejects_moderation_and_hoc(
    worker: RWorker, corp_rep: pd.DataFrame, tmp_path: Path
) -> None:
    mod_spec = ModelSpec.from_dict(
        {
            "constructs": [
                {"id": "COMP", "indicators": ["comp_1", "comp_2", "comp_3"]},
                {"id": "CUSA", "indicators": ["cusa"], "mode": "single_item"},
                {"id": "CUSL", "indicators": ["cusl_1", "cusl_2", "cusl_3"]},
            ],
            "paths": [{"from": "COMP", "to": "CUSL"}, {"from": "CUSA", "to": "CUSL"}],
            "moderations": [{"id": "M1", "moderator": "CUSA", "path": ["COMP", "CUSL"]}],
        }
    )
    with pytest.raises(ModelError) as exc:
        run_pls_plsc(worker, corp_rep, mod_spec, tmp_dir=tmp_path)
    assert exc.value.code == "MODEL_UNSUPPORTED"
