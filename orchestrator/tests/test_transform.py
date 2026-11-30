"""Data transformations (docs/06): reverse coding and computed scores, rebuilt from the source."""

from __future__ import annotations

from pathlib import Path

import pandas as pd
import pytest

from sematrix.data.importers import import_data
from sematrix.data.transform import transform_dataset
from sematrix.errors import DataError


@pytest.fixture()
def survey(tmp_path: Path):  # type: ignore[no-untyped-def]
    csv = tmp_path / "survei.csv"
    csv.write_text("gender,x1,x2,x3\nL,1,5,4\nP,2,4,\nP,5,1,2\n", encoding="utf-8")
    return import_data(csv)


def test_reverse_code_likert(survey) -> None:  # type: ignore[no-untyped-def]
    out = transform_dataset(survey, [{"op": "reverse", "columns": ["x1"], "min": 1, "max": 5}])
    assert out.frame["x1"].tolist() == [5, 4, 1]
    assert survey.frame["x1"].tolist() == [1, 2, 5]  # source unchanged
    assert out.meta["source_dataset_id"] == survey.id
    assert out.meta["transforms"][0]["op"] == "reverse"
    assert out.id != survey.id


def test_compute_mean_and_sum_with_missing(survey) -> None:  # type: ignore[no-untyped-def]
    ops = [
        {"op": "compute", "name": "X_mean", "columns": ["x1", "x2", "x3"], "fn": "mean"},
        {"op": "compute", "name": "X_sum", "columns": ["x1", "x2"], "fn": "sum"},
    ]
    out = transform_dataset(survey, ops)
    assert out.frame["X_mean"].iloc[0] == pytest.approx(10 / 3)
    assert pd.isna(out.frame["X_mean"].iloc[1])  # a missing input gives a missing score
    assert out.frame["X_sum"].tolist() == [6, 6, 6]
    names = [c["name"] for c in out.meta["columns"]]
    assert names[-2:] == ["X_mean", "X_sum"]


def test_same_operations_same_id_and_undo(survey) -> None:  # type: ignore[no-untyped-def]
    op = {"op": "reverse", "columns": ["x2"], "min": 1, "max": 5}
    a = transform_dataset(survey, [op])
    b = transform_dataset(survey, [op])
    assert a.id == b.id
    undone = transform_dataset(survey, [])
    assert undone.frame.equals(survey.frame)


@pytest.mark.parametrize(
    "op",
    [
        {"op": "reverse", "columns": ["x1"], "min": 1, "max": 4},  # 5 is outside 1..4
        {"op": "reverse", "columns": ["gender"], "min": 1, "max": 5},  # text column
        {"op": "reverse", "columns": ["nope"], "min": 1, "max": 5},
        {"op": "compute", "name": "x1", "columns": ["x2"]},  # name exists
        {"op": "compute", "name": "S", "columns": ["x1"], "fn": "median"},
        {"op": "shuffle"},
    ],
)
def test_invalid_operations(survey, op) -> None:  # type: ignore[no-untyped-def]
    with pytest.raises(DataError):
        transform_dataset(survey, [op])
