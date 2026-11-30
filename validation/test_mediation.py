"""Specific indirect effects and mediation types against SmartPLS 4 (Primer 3e, ch. 6-7).

In the extended model COMP and LIKE reach CUSL through CUSA only, so the specific indirect
effects COMP -> CUSA -> CUSL and LIKE -> CUSA -> CUSL equal the printed total indirect effects
(Exhibit A7.2). Primer ch. 7 classifies COMP as indirect-only (full) mediation and LIKE as
complementary (partial) mediation.
"""

from __future__ import annotations

from pathlib import Path
from typing import Any

import pandas as pd
import pytest

from sematrix.analysis import run_pls, run_pls_bootstrap
from sematrix.jobs.rworker_client import RWorker
from sematrix.model.spec import ModelSpec
from sematrix.settings import BootstrapSettings

pytestmark = pytest.mark.literature

TOL = 0.0005 + 1e-9


def rows(result: dict[str, Any], table: str) -> dict[str, dict[str, Any]]:
    tbl = result["tables"][table]
    return {r[0]: dict(zip(tbl["columns"], r, strict=True)) for r in tbl["data"]}


@pytest.fixture(scope="module")
def boot(
    worker: RWorker, corp_rep: pd.DataFrame, extended_model: ModelSpec,
    tmp_path_factory: pytest.TempPathFactory,
) -> dict[str, Any]:
    return run_pls_bootstrap(
        worker, corp_rep, extended_model, boot=BootstrapSettings(nboot=2000),
        tmp_dir=tmp_path_factory.mktemp("med"),
    )


def test_specific_indirect_values(
    worker: RWorker, corp_rep: pd.DataFrame, extended_model: ModelSpec, tmp_path: Path,
    primer3e: dict[str, Any],
) -> None:
    printed = primer3e["extended_model"]["total_indirect"]
    run = rows(run_pls(worker, corp_rep, extended_model, tmp_dir=tmp_path), "specific_indirect")
    for source in ("COMP", "LIKE"):
        route = f"{source} -> CUSA -> CUSL"
        assert run[route]["value"] == pytest.approx(printed[f"{source}->CUSL"][0], abs=TOL)
    # Every route has 1..4 mediators and starts/ends where its name says.
    for route, r in run.items():
        parts = route.split(" -> ")
        assert 3 <= len(parts) <= 6 and (parts[0], parts[-1]) == (r["from"], r["to"])


def test_bootstrap_specific_indirect_and_mediation_types(
    boot: dict[str, Any], primer3e: dict[str, Any]
) -> None:
    printed = primer3e["extended_model"]["total_indirect"]
    spec = rows(boot, "boot_specific_indirect")
    for source in ("COMP", "LIKE"):
        r = spec[f"{source} -> CUSA -> CUSL"]
        original, t, p, lo, hi = printed[f"{source}->CUSL"]
        assert r["original"] == pytest.approx(original, abs=TOL)
        # Other resamples than SmartPLS: same decision, SE within 10 %.
        assert (r["p"] < 0.05) == (p < 0.05)
        assert r["stdev"] == pytest.approx(original / t, rel=0.10)
    med = rows(boot, "mediation_analysis")
    assert med["COMP -> CUSA -> CUSL"]["type"] == "indirect_only"
    assert med["LIKE -> CUSA -> CUSL"]["type"] == "complementary"
    for r in med.values():
        assert r["indirect"] == spec[r["route"]]["original"]


def test_hypothesis_decisions_end_to_end(
    worker: RWorker, corp_rep: pd.DataFrame, tmp_path: Path
) -> None:
    """Primer 3e ch. 6-7: COMP -> CUSL is not significant (0.006), LIKE -> CUSL is (0.344), and the
    indirect effect COMP -> CUSA -> CUSL is significant (p = 0.034)."""
    from conftest import CORE_PATHS, DRIVER_PATHS, FORMATIVE, REFLECTIVE

    spec = ModelSpec.from_dict(
        {
            "constructs": FORMATIVE + REFLECTIVE,
            "paths": DRIVER_PATHS + CORE_PATHS,
            "hypotheses": [
                {"id": "H1", "type": "direct", "path": ["COMP", "CUSL"]},
                {"id": "H2", "type": "direct", "path": ["LIKE", "CUSL"]},
                {"id": "H3", "type": "indirect", "path": ["COMP", "CUSA", "CUSL"]},
                {"id": "H4", "type": "direct", "path": ["LIKE", "CUSL"], "direction": "negative"},
            ],
        }
    )
    boot = run_pls_bootstrap(
        worker, corp_rep, spec, boot=BootstrapSettings(nboot=1000), tmp_dir=tmp_path
    )
    decisions = {r["hypothesis"]: r["decision"] for r in rows(boot, "hypothesis_tests").values()}
    assert decisions == {
        "H1": "not_supported", "H2": "supported", "H3": "supported", "H4": "not_supported"
    }
