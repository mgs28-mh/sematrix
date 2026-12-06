"""Data transformations (docs/06): reverse coding, computed scores and case filter (ADR-062),
rebuilt from the source."""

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
        {"op": "filter", "conditions": []},
        {"op": "filter", "conditions": [{"column": "x1", "operator": "eq", "value": "dua"}]},
        {"op": "filter", "conditions": [{"column": "x1", "operator": "gt"}]},
        {"op": "filter", "conditions": [{"column": "gender", "operator": "gt", "value": "L"}]},
        {"op": "filter", "conditions": [{"column": "x1", "operator": "like", "value": "1"}]},
        {"op": "filter", "conditions": [{"column": "nope", "operator": "eq", "value": "1"}]},
        {
            "op": "filter",
            "combine": "xor",
            "conditions": [{"column": "x1", "operator": "eq", "value": "1"}],
        },
    ],
)
def test_invalid_operations(survey, op) -> None:  # type: ignore[no-untyped-def]
    with pytest.raises(DataError):
        transform_dataset(survey, [op])


def keep(survey, conditions, combine="all"):  # type: ignore[no-untyped-def]
    op = {"op": "filter", "conditions": conditions, "combine": combine}
    return transform_dataset(survey, [op])


def test_filter_numeric_and_text(survey) -> None:  # type: ignore[no-untyped-def]
    women = keep(survey, [{"column": "gender", "operator": "eq", "value": "P"}])
    assert women.frame["x1"].tolist() == [2, 5]
    assert women.frame.index.tolist() == [0, 1]  # renumbered for preview and job data
    assert women.meta["rows"] == 2 and women.meta["source_rows"] == 3
    assert women.id != survey.id
    high = keep(survey, [{"column": "x1", "operator": "ge", "value": "2"}])
    assert high.frame["x1"].tolist() == [2, 5]
    assert keep(survey, [{"column": "x2", "operator": "lt", "value": "4,5"}]).frame[
        "x2"
    ].tolist() == [4, 1]  # decimal comma as typed in Indonesian


def test_filter_all_versus_any(survey) -> None:  # type: ignore[no-untyped-def]
    conds = [
        {"column": "gender", "operator": "eq", "value": "P"},
        {"column": "x1", "operator": "eq", "value": "1"},
    ]
    with pytest.raises(DataError):  # no woman has x1 = 1
        keep(survey, conds, "all")
    assert keep(survey, conds, "any").frame["x1"].tolist() == [1, 2, 5]
    both = [conds[0], {"column": "x2", "operator": "le", "value": "1"}]
    assert keep(survey, both, "all").frame["x1"].tolist() == [5]


def test_filter_missing_cells(survey) -> None:  # type: ignore[no-untyped-def]
    # x3 is blank in row 2: it meets "missing" and no comparison, "ne" included.
    assert keep(survey, [{"column": "x3", "operator": "missing"}]).frame["x1"].tolist() == [2]
    assert keep(survey, [{"column": "x3", "operator": "present"}]).frame["x1"].tolist() == [1, 5]
    assert keep(survey, [{"column": "x3", "operator": "ne", "value": "4"}]).frame[
        "x1"
    ].tolist() == [5]
    # The filtered data set reports its own missing count.
    present = keep(survey, [{"column": "x3", "operator": "present"}])
    x3 = next(c for c in present.meta["columns"] if c["name"] == "x3")
    assert x3["missing"] == 0


def test_filter_numeric_category_with_blanks(tmp_path: Path) -> None:
    # A group column with a blank is read as float (1.0, 2.0, NaN); "1" must still match.
    csv = tmp_path / "g.csv"
    csv.write_text("grp,x1\n1,3\n2,4\n,5\n", encoding="utf-8")
    out = keep(import_data(csv), [{"column": "grp", "operator": "eq", "value": "1"}])
    assert out.frame["x1"].tolist() == [3]


def test_filter_that_keeps_nothing_is_refused(survey) -> None:  # type: ignore[no-untyped-def]
    with pytest.raises(DataError) as err:
        keep(survey, [{"column": "x1", "operator": "gt", "value": "9"}])
    assert err.value.code == "DATA_FILTER_EMPTY"


def test_filter_after_compute_sees_the_new_column(survey) -> None:  # type: ignore[no-untyped-def]
    ops = [
        {"op": "compute", "name": "S", "columns": ["x1", "x2"], "fn": "sum"},
        {"op": "filter", "conditions": [{"column": "S", "operator": "eq", "value": "6"}]},
    ]
    assert len(transform_dataset(survey, ops).frame) == 3
