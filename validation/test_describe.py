"""data.describe: psych/nortest output mapped back to column names (docs/06).

pandas is an independent reference here: Series.skew()/kurt() are the bias-adjusted G1/G2
estimators, the same as psych::describe(type = 2) and Excel SKEW()/KURT().
"""

from __future__ import annotations

from pathlib import Path
from typing import Any

import pandas as pd
import pytest

from sematrix.analysis import run_describe
from sematrix.jobs.rworker_client import RWorker

pytestmark = pytest.mark.literature


def _rows(result: dict[str, Any], table: str) -> list[dict[str, Any]]:
    tbl = result["tables"][table]
    return [dict(zip(tbl["columns"], row, strict=True)) for row in tbl["data"]]


@pytest.fixture(scope="module")
def described(
    worker: RWorker, corp_rep: pd.DataFrame, tmp_path_factory: pytest.TempPathFactory
) -> tuple[dict[str, Any], pd.DataFrame]:
    # Odd names must survive the round trip through safe ids (ADR-016).
    data = corp_rep[["comp_1", "comp_2", "like_1", "cusa", "cusl_1"]].rename(
        columns={"comp_1": "Kompetensi 1 (Ñ)", "cusa": "kepuasan; total"}
    )
    tmp: Path = tmp_path_factory.mktemp("describe")
    return run_describe(worker, data, tmp_dir=tmp), data


def test_descriptives_match_pandas(described: tuple[dict[str, Any], pd.DataFrame]) -> None:
    result, data = described
    assert result["kind"] == "data.describe"
    rows = {r["indicator"]: r for r in _rows(result, "descriptives")}
    assert list(rows) == list(data.columns)
    for name, col in data.items():
        row = rows[name]
        obs = col.dropna()
        assert row["n"] == len(obs)
        assert row["missing"] == int(col.isna().sum())
        assert row["mean"] == pytest.approx(obs.mean(), abs=1e-9)
        assert row["median"] == pytest.approx(obs.median(), abs=1e-9)
        assert row["min"] == obs.min() and row["max"] == obs.max()
        assert row["sd"] == pytest.approx(obs.std(ddof=1), abs=1e-9)
        assert row["skewness"] == pytest.approx(obs.skew(), abs=1e-9)
        assert row["excess_kurtosis"] == pytest.approx(obs.kurt(), abs=1e-9)
        assert 0 <= row["cvm_p"] <= 1


def test_missing_summary_and_mardia(described: tuple[dict[str, Any], pd.DataFrame]) -> None:
    result, data = described
    (summary,) = _rows(result, "missing_summary")
    complete = int(data.notna().all(axis=1).sum())
    assert summary["rows"] == len(data)
    assert summary["complete_rows"] == complete
    assert summary["missing_cells"] == int(data.isna().sum().sum())
    assert result["n"] == complete and result["n_original"] == len(data)
    mardia = {r["measure"]: r for r in _rows(result, "mardia")}
    assert set(mardia) == {"skewness", "kurtosis"}
    assert all(0 <= r["p"] <= 1 for r in mardia.values())
    assert result["r_packages"]["psych"] and result["r_packages"]["nortest"]


def test_respondent_profile_frequencies(
    worker: RWorker, corp_rep: pd.DataFrame, tmp_path: Path
) -> None:
    """Text columns are counted by category; the numeric part is unchanged."""
    data = corp_rep[["comp_1", "comp_2"]].copy()
    data["Jenis kelamin"] = ["Laki-laki" if i % 3 else "Perempuan" for i in range(len(data))]
    data.loc[0, "Jenis kelamin"] = None
    res = run_describe(worker, data, tmp_dir=tmp_path)
    freq = _rows(res, "frequencies")
    assert {r["variable"] for r in freq} == {"Jenis kelamin"}
    counts = {r["category"]: r["n"] for r in freq}
    expected = data["Jenis kelamin"].value_counts(dropna=False)
    assert counts["Laki-laki"] == expected["Laki-laki"]
    assert counts["Perempuan"] == expected["Perempuan"]
    assert counts[None] == 1
    assert sum(r["share"] for r in freq) == pytest.approx(1.0)
    assert [r["indicator"] for r in _rows(res, "descriptives")] == ["comp_1", "comp_2"]
