"""Protocol channel (ADR-017) and safe identifiers (ADR-016)."""

from __future__ import annotations

from pathlib import Path
from typing import Any

import pandas as pd
import pytest
from conftest import lookup

from sematrix.analysis import run_pls
from sematrix.errors import DataError, RWorkerError
from sematrix.jobs.rworker_client import RWorker
from sematrix.model.spec import ModelSpec

pytestmark = pytest.mark.protocol

# Original name -> awkward name: spaces, dots, leading digit, non-ASCII, R keywords.
AWKWARD = {
    "comp_1": "Kompetensi 1",
    "comp_2": "komp.2",
    "comp_3": "3komp",
    "like_1": "suka é 日本",
    "like_2": "NA",
    "like_3": "TRUE",
    "cusa": "function",
    "cusl_1": "if",
    "cusl_2": " loyal 2",
    "cusl_3": "loyal-3",
}
CONSTRUCTS = {
    "COMP": "Kompetensi Perusahaan",
    "LIKE": "Rasa Suka é",
    "CUSA": "NULL",
    "CUSL": "1 Loyalitas",
}


def test_stray_stdout_does_not_break_protocol(worker: RWorker) -> None:
    before = len(worker.stray_stdout)
    reply = worker.request("selftest_stray", {"echo": "Kepuasan – é 日本"})
    assert reply["echo"] == "Kepuasan – é 日本"
    assert any("stray cat() line" in line for line in worker.stray_stdout[before:])
    assert worker.request("ping", {})["pong"] is True


def test_unknown_function_returns_coded_error(worker: RWorker) -> None:
    with pytest.raises(RWorkerError) as info:
        worker.request("no_such_fn", {})
    assert info.value.code == "R_UNKNOWN_FN"
    assert worker.request("ping", {})["pong"] is True


def test_awkward_names_give_identical_results(
    worker: RWorker, corp_rep: pd.DataFrame, simple_model: ModelSpec, tmp_path: Path
) -> None:
    baseline = run_pls(worker, corp_rep, simple_model, tmp_dir=tmp_path)
    renamed_spec = ModelSpec.from_dict(
        {
            "constructs": [
                {
                    "id": CONSTRUCTS[c.id],
                    "indicators": [AWKWARD[i] for i in c.indicators],
                    "mode": c.mode,
                }
                for c in simple_model.constructs
            ],
            "paths": [
                {"from": CONSTRUCTS[p.source], "to": CONSTRUCTS[p.target]}
                for p in simple_model.paths
            ],
        }
    )
    renamed = run_pls(worker, corp_rep.rename(columns=AWKWARD), renamed_spec, tmp_dir=tmp_path)

    def rows(result: dict[str, Any], table: str) -> list[list[Any]]:
        return result["tables"][table]["data"]

    for table in (
        "path_coefficients",
        "outer_loadings",
        "outer_weights",
        "reliability",
        "r_squared",
    ):
        base_values = [[v for v in row if not isinstance(v, str)] for row in rows(baseline, table)]
        new_values = [[v for v in row if not isinstance(v, str)] for row in rows(renamed, table)]
        assert new_values == base_values, table
    assert lookup(renamed, "path_coefficients", **{"from": "NULL", "to": "1 Loyalitas"}) == lookup(
        baseline, "path_coefficients", **{"from": "CUSA", "to": "CUSL"}
    )
    assert renamed["tables"]["htmt"]["index"] == [CONSTRUCTS[c.id] for c in simple_model.constructs]


def test_job_path_with_spaces_and_non_ascii(
    worker: RWorker, corp_rep: pd.DataFrame, simple_model: ModelSpec, tmp_path: Path
) -> None:
    job_root = tmp_path / "Budi Santoso" / "Données é 日本"
    result = run_pls(worker, corp_rep, simple_model, tmp_dir=job_root)
    assert result["converged"] is True
    assert not any(job_root.iterdir()), "job folder must be removed after the run"


def test_missing_column_is_reported_before_r(
    worker: RWorker, corp_rep: pd.DataFrame, simple_model: ModelSpec, tmp_path: Path
) -> None:
    with pytest.raises(DataError) as info:
        run_pls(worker, corp_rep.drop(columns=["cusa"]), simple_model, tmp_dir=tmp_path)
    assert info.value.code == "DATA_COLUMN_NOT_FOUND"
