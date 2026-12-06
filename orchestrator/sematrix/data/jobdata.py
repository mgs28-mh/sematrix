"""Writes the subset of data a job needs to Parquet, under safe column ids (ADR-006, ADR-016)."""

from __future__ import annotations

from pathlib import Path

import pandas as pd
import pyarrow as pa
import pyarrow.parquet as pq

from sematrix.errors import DataError
from sematrix.model.ids import IdMap


def category_text(value: object) -> str | None:
    """A category as text: 1.0 (a numeric column with blanks) is "1"."""
    # unused-ignore: newer pandas-stubs (CI) accept the call, the pinned local ones do not.
    if pd.isna(value):  # type: ignore[call-overload, unused-ignore]
        return None
    if isinstance(value, float) and value.is_integer():
        return str(int(value))
    return str(value)


def write_job_data(
    df: pd.DataFrame, idmap: IdMap, path: Path, text_columns: dict[str, str] | None = None
) -> None:
    """Write the model's indicator columns as float64 with safe ids. Missing cells become null.

    `text_columns` (name -> safe id) are written as strings, e.g. demographic categories.
    """
    columns: dict[str, pd.Series] = {}
    for name, safe_id in idmap.indicators.items():
        if name not in df.columns:
            raise DataError("DATA_COLUMN_NOT_FOUND", f"column not found in data set: {name}")
        try:
            columns[safe_id] = pd.to_numeric(df[name], errors="raise").astype("float64")
        except (ValueError, TypeError) as exc:
            raise DataError("DATA_COLUMN_NOT_NUMERIC", f"column is not numeric: {name}") from exc
    for name, safe_id in (text_columns or {}).items():
        if name not in df.columns:
            raise DataError("DATA_COLUMN_NOT_FOUND", f"column not found in data set: {name}")
        series = df[name]
        columns[safe_id] = series.map(category_text).astype("object")
    path.parent.mkdir(parents=True, exist_ok=True)
    table = pa.Table.from_pandas(pd.DataFrame(columns), preserve_index=False)
    pq.write_table(table, path)
