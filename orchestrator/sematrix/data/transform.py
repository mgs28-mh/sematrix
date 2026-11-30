"""Data transformations before analysis (docs/06): reverse coding and computed scores.

These are data preparation, not statistics (docs/06 assigns them to Python). Every transformed
data set keeps the id of its source and the full list of operations, and is always rebuilt from
the source frame, so undo is "drop the last operation" and a project can be reproduced.

    reverse  x' = (min + max) - x      for a Likert item scored min..max (e.g. 1..5 -> 5..1)
    compute  mean or sum of the given columns per row; a row with any missing input is missing
"""

from __future__ import annotations

import hashlib
import json
from typing import Any

import pandas as pd

from sematrix.data.importers import Dataset, describe_columns
from sematrix.errors import DataError


def _numeric(frame: pd.DataFrame, column: str) -> pd.Series:
    if column not in frame.columns:
        raise DataError("DATA_COLUMN_NOT_FOUND", f"column not found in data set: {column}")
    if not pd.api.types.is_numeric_dtype(frame[column]):
        raise DataError("DATA_COLUMN_NOT_NUMERIC", f"column is not numeric: {column}")
    return frame[column].astype("float64")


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
        "columns": describe_columns(frame),
        "source_dataset_id": source.id,
        "transforms": list(operations),
    }
    return Dataset(id=f"d_{digest.hexdigest()[:12]}", frame=frame, meta=meta)
