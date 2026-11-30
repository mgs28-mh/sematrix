"""Shared fixtures for validation tests: one warm R worker, the reference data set, the models."""

from __future__ import annotations

import json
import os
from collections.abc import Iterator
from pathlib import Path
from typing import Any

import pandas as pd
import pytest

from sematrix.jobs.rworker_client import RWorker
from sematrix.model.spec import ModelSpec
from sematrix.paths import rscript_path, rworker_dir

HERE = Path(__file__).parent

# Temp folders and job files stay in <repo>\.cache even without scripts/dev-env.ps1 (drive C rule).
_CACHE = HERE.parent / ".cache"
os.environ.setdefault("PYTEST_DEBUG_TEMPROOT", str(_CACHE / "pytest"))
os.environ.setdefault("SEMATRIX_TMP", str(_CACHE / "tmp"))
os.environ.setdefault("SEMATRIX_WORK", str(_CACHE / "work"))
# Not setdefault: a developer's own team profile must not decide what the tests see.
os.environ["SEMATRIX_CONFIG"] = str(_CACHE / "pytest" / "no-team-profile")
Path(os.environ["PYTEST_DEBUG_TEMPROOT"]).mkdir(parents=True, exist_ok=True)


def pytest_configure(config: pytest.Config) -> None:
    config.addinivalue_line(
        "markers", "literature: compare with numbers printed for SmartPLS/lavaan"
    )
    config.addinivalue_line("markers", "protocol: protocol channel and safe identifiers")
    config.addinivalue_line("markers", "determinism: same seed gives identical numbers")


@pytest.fixture(scope="session")
def worker() -> Iterator[RWorker]:
    with RWorker(rscript_path(), rworker_dir()) as w:
        yield w


@pytest.fixture(scope="session")
def corp_rep() -> pd.DataFrame:
    """Corporate reputation data (n = 344). Missing values are coded -99."""
    return pd.read_csv(HERE / "datasets" / "corp_rep.csv", na_values=[-99, "-99"])


@pytest.fixture(scope="session")
def primer3e() -> dict[str, Any]:
    path = HERE / "expected" / "literature" / "smartpls_primer3e_cases.json"
    return json.loads(path.read_text(encoding="utf-8"))


def _items(prefix: str, n: int) -> list[str]:
    return [f"{prefix}{i}" for i in range(1, n + 1)]


REFLECTIVE = [
    {"id": "COMP", "indicators": _items("comp_", 3), "mode": "reflective"},
    {"id": "LIKE", "indicators": _items("like_", 3), "mode": "reflective"},
    {"id": "CUSA", "indicators": ["cusa"], "mode": "single_item"},
    {"id": "CUSL", "indicators": _items("cusl_", 3), "mode": "reflective"},
]
FORMATIVE = [
    {"id": "QUAL", "indicators": _items("qual_", 8), "mode": "formative"},
    {"id": "PERF", "indicators": _items("perf_", 5), "mode": "formative"},
    {"id": "CSOR", "indicators": _items("csor_", 5), "mode": "formative"},
    {"id": "ATTR", "indicators": _items("attr_", 3), "mode": "formative"},
]
CORE_PATHS = [
    {"from": "COMP", "to": "CUSA"},
    {"from": "COMP", "to": "CUSL"},
    {"from": "LIKE", "to": "CUSA"},
    {"from": "LIKE", "to": "CUSL"},
    {"from": "CUSA", "to": "CUSL"},
]
DRIVER_PATHS = [
    {"from": driver, "to": target}
    for driver in ("QUAL", "PERF", "CSOR", "ATTR")
    for target in ("COMP", "LIKE")
]


@pytest.fixture(scope="session")
def simple_model() -> ModelSpec:
    return ModelSpec.from_dict({"constructs": REFLECTIVE, "paths": CORE_PATHS})


@pytest.fixture(scope="session")
def extended_model() -> ModelSpec:
    return ModelSpec.from_dict(
        {"constructs": FORMATIVE + REFLECTIVE, "paths": DRIVER_PATHS + CORE_PATHS}
    )


def lookup(result: dict[str, Any], table: str, value: str = "value", **keys: str) -> float:
    """Value of one cell of a `list` table, selected by its key columns."""
    tbl = result["tables"][table]
    cols = tbl["columns"]
    matches = [row for row in tbl["data"] if all(row[cols.index(k)] == v for k, v in keys.items())]
    assert len(matches) == 1, f"{table} {keys}: expected one row, found {len(matches)}"
    return float(matches[0][cols.index(value)])


def cell(result: dict[str, Any], table: str, row: str, col: str) -> float | None:
    """Value of one cell of a `matrix` table."""
    tbl = result["tables"][table]
    value = tbl["data"][tbl["index"].index(row)][tbl["columns"].index(col)]
    return None if value is None else float(value)
