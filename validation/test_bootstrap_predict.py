"""`pls.bootstrap` and `pls.predict`: determinism (ADR-013) and SmartPLS 4 numbers (ADR-030).

Resampling uses a different random number generator than SmartPLS, so printed values are
compared statistically: standard errors within 5 %, same significance decisions, RMSE close.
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
from sematrix.settings import BootstrapSettings, PredictSettings

BOOT_TABLES = (
    "boot_path_coefficients",
    "boot_effects_indirect_total",
    "boot_effects_total",
    "boot_outer_loadings",
    "boot_outer_weights",
    "boot_htmt",
)


def split(key: str) -> tuple[str, str]:
    source, target = key.split("->")
    return source, target


def tables(result: dict[str, Any]) -> dict[str, list[list[Any]]]:
    return {name: result["tables"][name]["data"] for name in BOOT_TABLES}


@pytest.mark.determinism
def test_chunk_split_does_not_change_numbers(
    worker: RWorker, corp_rep: pd.DataFrame, simple_model: ModelSpec, tmp_path: Path
) -> None:
    progress: list[dict[str, Any]] = []
    chunked = run_pls_bootstrap(
        worker,
        corp_rep,
        simple_model,
        boot=BootstrapSettings(nboot=90, first_chunk=30, max_chunks=3),
        tmp_dir=tmp_path,
        on_progress=progress.append,
    )
    single = run_pls_bootstrap(
        worker,
        corp_rep,
        simple_model,
        boot=BootstrapSettings(nboot=90, max_chunks=1),
        tmp_dir=tmp_path,
    )
    # The split after the first chunk depends on measured speed; only its shape is fixed.
    chunks = chunked["run_info"]["chunks"]
    assert chunks[0] == 30 and sum(chunks) == 90 and 2 <= len(chunks) <= 3
    assert single["run_info"]["chunks"] == [90]
    assert chunked["run_info"]["nboot"] == single["run_info"]["nboot"] == 90
    assert tables(chunked) == tables(single)
    assert len(progress) == len(chunks)
    assert progress[0]["fraction"] == pytest.approx(30 / 90) and progress[-1]["fraction"] == 1.0
    assert chunked["seed"] == 1234


@pytest.mark.determinism
def test_seed_controls_the_distribution(
    worker: RWorker, corp_rep: pd.DataFrame, simple_model: ModelSpec, tmp_path: Path
) -> None:
    def run(seed: int) -> dict[str, list[list[Any]]]:
        boot = BootstrapSettings(nboot=60, seed=seed)
        return tables(
            run_pls_bootstrap(worker, corp_rep, simple_model, boot=boot, tmp_dir=tmp_path)
        )

    assert run(1234) == run(1234)
    assert run(1234) != run(99)


def test_bootstrap_original_equals_algorithm(
    worker: RWorker, corp_rep: pd.DataFrame, simple_model: ModelSpec, tmp_path: Path
) -> None:
    base = run_pls(worker, corp_rep, simple_model, tmp_dir=tmp_path)
    boot = run_pls_bootstrap(
        worker, corp_rep, simple_model, boot=BootstrapSettings(nboot=60), tmp_dir=tmp_path
    )
    for row in base["tables"]["path_coefficients"]["data"]:
        keys = {"from": row[0], "to": row[1]}
        assert lookup(boot, "boot_path_coefficients", "original", **keys) == row[2]
    # single-item loading is constant: no t or p value. It is 1 up to rounding (0.999999999999997
    # on macOS arm64); resample.R treats a spread <= 1e-12 as constant.
    single = lookup(boot, "boot_outer_loadings", "original", indicator="cusa")
    assert single == pytest.approx(1.0, abs=1e-12)
    cols = boot["tables"]["boot_outer_loadings"]["columns"]
    cusa = next(r for r in boot["tables"]["boot_outer_loadings"]["data"] if r[0] == "cusa")
    assert cusa[cols.index("t")] is None and cusa[cols.index("p")] is None


def test_invalid_settings_are_rejected() -> None:
    with pytest.raises(SematrixError) as info:
        BootstrapSettings(ci="studentized")  # type: ignore[arg-type]
    assert info.value.code == "SETTING_INVALID"


def _rows(result: dict[str, Any], table: str) -> list[dict[str, Any]]:
    tbl = result["tables"][table]
    return [dict(zip(tbl["columns"], row, strict=True)) for row in tbl["data"]]


@pytest.mark.literature
def test_bootstrap_htmt_has_draws(
    worker: RWorker, corp_rep: pd.DataFrame, simple_model: ModelSpec, tmp_path: Path,
    primer3e: dict[str, Any],
) -> None:
    """seminr keeps bootstrap HTMT in the other triangle; every HTMT row must have draws."""
    boot = run_pls_bootstrap(
        worker, corp_rep, simple_model, boot=BootstrapSettings(nboot=200), tmp_dir=tmp_path
    )
    rows = _rows(boot, "boot_htmt")
    assert len(rows) == 6
    for r in rows:
        assert r["stdev"] is not None and r["stdev"] > 0
        assert r["ci_lo"] < r["original"] < r["ci_hi"]
    cusa_comp = next(r for r in rows if {r["construct_a"], r["construct_b"]} == {"CUSA", "COMP"})
    printed = primer3e["reflective"]["htmt"]["CUSA-COMP"]
    assert cusa_comp["original"] == pytest.approx(printed, abs=5e-4)


@pytest.mark.literature
def test_bca_adds_tables_and_leaves_percentile_alone(
    worker: RWorker, corp_rep: pd.DataFrame, simple_model: ModelSpec, tmp_path: Path
) -> None:
    pct = run_pls_bootstrap(
        worker, corp_rep, simple_model, boot=BootstrapSettings(nboot=300), tmp_dir=tmp_path
    )
    bca = run_pls_bootstrap(
        worker, corp_rep, simple_model, boot=BootstrapSettings(nboot=300, ci="bca"),
        tmp_dir=tmp_path,
    )
    assert tables(bca) == tables(pct)
    for name in BOOT_TABLES:
        base = _rows(pct, name)
        corrected = _rows(bca, f"{name}_bca")
        assert len(corrected) == len(base)
        for b, c in zip(base, corrected, strict=True):
            assert [b[k] for k in list(b)[:2]] == [c[k] for k in list(c)[:2]]
            assert c["original"] == pytest.approx(b["original"], abs=1e-12)
            assert c["mean"] == pytest.approx(b["mean"], abs=1e-12)
            assert c["bias"] == pytest.approx(c["mean"] - c["original"], abs=1e-12)
            if b["t"] is None:  # single item: constant draws (R reports no t)
                assert c["ci_lo"] is None and c["ci_hi"] is None
            else:
                assert c["ci_lo"] is not None, (name, b)
                assert c["ci_lo"] < c["ci_hi"]
                # BCa moves the percentile bounds by a fraction of the spread, not more.
                assert abs(c["ci_lo"] - b["ci_lo"]) < 2 * b["stdev"]


@pytest.mark.literature
def test_bootstrap_matches_smartpls(
    worker: RWorker,
    corp_rep: pd.DataFrame,
    extended_model: ModelSpec,
    primer3e: dict[str, Any],
    tmp_path: Path,
) -> None:
    """5000 subsamples vs SmartPLS 4 with 10,000 (Primer 3e, Exhibits A6.7 and A6.8)."""
    result = run_pls_bootstrap(worker, corp_rep, extended_model, tmp_dir=tmp_path)
    assert result["run_info"]["nboot"] == 5000
    assert len(result["run_info"]["chunks"]) <= 5
    ref = primer3e["extended_model"]
    for table, section in (
        ("boot_path_coefficients", "paths"),
        ("boot_effects_indirect_total", "total_indirect"),
    ):
        for key, (_estimate, t_book, p_book, _lo, _hi) in ref[section].items():
            source, target = split(key)
            keys = {"from": source, "to": target}
            t_app = lookup(result, table, "t", **keys)
            p_app = lookup(result, table, "p", **keys)
            lo, hi = lookup(result, table, "ci_lo", **keys), lookup(result, table, "ci_hi", **keys)
            assert t_book / t_app == pytest.approx(1.0, abs=0.05), f"{key}: standard error off"
            # PERF->CUSL is printed with p = 0.042 but a CI that touches zero; skip borderline p.
            if abs(p_book - 0.05) > 0.01:
                assert (p_app < 0.05) == (p_book < 0.05), f"{key}: significance decision differs"
            assert lo < lookup(result, table, "original", **keys) < hi


@pytest.mark.literature
def test_plspredict_matches_smartpls(
    worker: RWorker,
    corp_rep: pd.DataFrame,
    extended_model: ModelSpec,
    primer3e: dict[str, Any],
    tmp_path: Path,
) -> None:
    result = run_pls_predict(worker, corp_rep, extended_model, tmp_dir=tmp_path)
    again = run_pls_predict(worker, corp_rep, extended_model, tmp_dir=tmp_path)
    assert result["tables"]["predict_mv"]["data"] == again["tables"]["predict_mv"]["data"]
    other = run_pls_predict(
        worker, corp_rep, extended_model, predict=PredictSettings(seed=7), tmp_dir=tmp_path
    )
    assert other["tables"]["predict_mv"]["data"] != result["tables"]["predict_mv"]["data"]

    ref = primer3e["extended_model"]["plspredict"]
    for indicator, expected in ref["rmse_pls"].items():
        assert lookup(result, "predict_mv", "pls_rmse", indicator=indicator) == pytest.approx(
            expected, abs=0.01
        )
        assert lookup(result, "predict_mv", "q2_predict", indicator=indicator) > 0
    for indicator, expected in ref["rmse_lm"].items():
        assert lookup(result, "predict_mv", "lm_rmse", indicator=indicator) == pytest.approx(
            expected, abs=0.01
        )
    # Only indicators of endogenous constructs are predicted.
    constructs = {row[1] for row in result["tables"]["predict_mv"]["data"]}
    assert constructs == {"COMP", "LIKE", "CUSA", "CUSL"}
