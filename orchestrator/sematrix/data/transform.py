"""Data transformations before analysis (docs/06): reverse coding, computed scores, case filter.

These are data preparation, not statistics (docs/06 assigns them to Python). Every transformed
data set keeps the id of its source and the full list of operations, and is always rebuilt from
the source frame, so undo is "drop the last operation" and a project can be reproduced.

    reverse  x' = (min + max) - x      for a Likert item scored min..max (e.g. 1..5 -> 5..1)
    compute  mean or sum of the given columns per row; a row with any missing input is missing
    filter   keep the rows that meet all (combine = "all") or any (combine = "any") conditions,
             like SPSS Select Cases, PRELIS SC and the AMOS group value (ADR-062). A condition is
             column, operator and value; a missing cell meets only "missing", never a comparison.
"""

from __future__ import annotations

import hashlib
import json
from typing import Any

import pandas as pd

from sematrix.data.importers import Dataset, describe_columns
from sematrix.data.jobdata import category_text
from sematrix.errors import DataError

COMPARE = {"eq", "ne", "lt", "le", "gt", "ge"}
ORDERED = {"lt", "le", "gt", "ge"}
PRESENCE = {"missing", "present"}


def _numeric(frame: pd.DataFrame, column: str) -> pd.Series:
    if column not in frame.columns:
        raise DataError("DATA_COLUMN_NOT_FOUND", f"column not found in data set: {column}")
    if not pd.api.types.is_numeric_dtype(frame[column]):
        raise DataError("DATA_COLUMN_NOT_NUMERIC", f"column is not numeric: {column}")
    return frame[column].astype("float64")


def condition_mask(frame: pd.DataFrame, cond: dict[str, Any]) -> pd.Series:
    """Rows that meet one filter condition (see module docstring).

    A numeric column compares numbers, so the value must be a number. A text column compares the
    category text (eq/ne only); 1.0 in a numeric column with blanks reads as "1" (category_text).
    """
    column = str(cond["column"])
    operator = str(cond["operator"])
    if column not in frame.columns:
        raise DataError("DATA_COLUMN_NOT_FOUND", f"column not found in data set: {column}")
    series = frame[column]
    present = series.notna()
    if operator == "missing":
        return ~present
    if operator == "present":
        return present
    if operator not in COMPARE:
        raise DataError("DATA_TRANSFORM_INVALID", f"unknown filter operator: {operator}")
    raw = cond.get("value")
    if raw is None or str(raw).strip() == "":
        raise DataError("DATA_TRANSFORM_INVALID", f"filter on {column} needs a value")
    if pd.api.types.is_numeric_dtype(series):
        try:
            value: Any = float(str(raw).strip().replace(",", "."))
        except ValueError as exc:
            raise DataError(
                "DATA_TRANSFORM_INVALID", f"{column} is numeric; {raw!r} is not a number"
            ) from exc
        values: pd.Series = series.astype("float64")
    else:
        if operator in ORDERED:
            raise DataError(
                "DATA_TRANSFORM_INVALID", f"{column} is text; only equal / not equal apply"
            )
        value = str(raw).strip()
        values = series.map(category_text)
    result: pd.Series = {
        "eq": values == value,
        "ne": values != value,
        "lt": values < value,
        "le": values <= value,
        "gt": values > value,
        "ge": values >= value,
    }[operator]
    mask: pd.Series = result.fillna(False).astype(bool) & present
    return mask


def filter_rows(frame: pd.DataFrame, op: dict[str, Any]) -> pd.DataFrame:
    conditions = op.get("conditions") or []
    if not conditions:
        raise DataError("DATA_TRANSFORM_INVALID", "a filter needs at least one condition")
    combine = op.get("combine", "all")
    if combine not in ("all", "any"):
        raise DataError("DATA_TRANSFORM_INVALID", f"unknown filter combine: {combine}")
    masks = [condition_mask(frame, c) for c in conditions]
    keep = masks[0]
    for mask in masks[1:]:
        keep = (keep & mask) if combine == "all" else (keep | mask)
    if not keep.any():
        raise DataError("DATA_FILTER_EMPTY", "no row meets the filter")
    return frame.loc[keep].reset_index(drop=True)


def apply_operation(frame: pd.DataFrame, op: dict[str, Any]) -> pd.DataFrame:
    """Apply one operation and return a new frame (see module docstring)."""
    kind = op.get("op")
    out = frame.copy()
    if kind == "reverse":
        lo, hi = float(op["min"]), float(op["max"])
        if not lo < hi:
            raise DataError("DATA_TRANSFORM_INVALID", "reverse coding needs min < max")
        for column in op["columns"]:
            values = _numeric(out, column)
            outside = values.dropna()[(values.dropna() < lo) | (values.dropna() > hi)]
            if not outside.empty:
                raise DataError(
                    "DATA_TRANSFORM_INVALID",
                    f"{column} has values outside {lo:g}..{hi:g} (e.g. {outside.iloc[0]:g})",
                )
            out[column] = (lo + hi) - values
        return out
    if kind == "compute":
        name = str(op["name"]).strip()
        if not name:
            raise DataError("DATA_TRANSFORM_INVALID", "a computed column needs a name")
        if name in out.columns:
            raise DataError("DATA_DUPLICATE_COLUMN", f"column already exists: {name}")
        columns = [str(c) for c in op["columns"]]
        if not columns:
            raise DataError("DATA_TRANSFORM_INVALID", "a computed column needs input columns")
        block = pd.concat([_numeric(out, c) for c in columns], axis=1)
        fn = op.get("fn", "mean")
        if fn not in ("mean", "sum"):
            raise DataError("DATA_TRANSFORM_INVALID", f"unknown function: {fn}")
        result = block.mean(axis=1) if fn == "mean" else block.sum(axis=1)
        out[name] = result.where(block.notna().all(axis=1))
        return out
    if kind == "filter":
        return filter_rows(out, op)
    raise DataError("DATA_TRANSFORM_INVALID", f"unknown operation: {kind}")


def transform_dataset(source: Dataset, operations: list[dict[str, Any]]) -> Dataset:
    """New Dataset = source with `operations` applied in order. The source is not changed."""
    frame = source.frame
    for op in operations:
        frame = apply_operation(frame, op)
    digest = hashlib.sha1(source.id.encode("utf-8"))
    digest.update(json.dumps(operations, sort_keys=True).encode("utf-8"))
    meta = {
        **source.meta,
        "rows": int(len(frame)),
        "source_rows": int(len(source.frame)),
        "columns": describe_columns(frame),
        "source_dataset_id": source.id,
        "transforms": list(operations),
    }
    return Dataset(id=f"d_{digest.hexdigest()[:12]}", frame=frame, meta=meta)
