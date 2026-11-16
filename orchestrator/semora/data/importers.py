"""Data import for CSV/TXT, XLSX/XLS, and SPSS SAV (docs/06-data-preprocessing.md)."""

from __future__ import annotations

import csv
import hashlib
import json
import re
from dataclasses import dataclass
from pathlib import Path
from typing import Any

import pandas as pd

from semora.errors import DataError

_SAMPLE_BYTES = 64 * 1024
_DECIMAL_COMMA = re.compile(r"(?<![\d.])\d+,\d+(?![\d,])")


@dataclass(frozen=True)
class Dataset:
    id: str
    frame: pd.DataFrame
    meta: dict[str, Any]


def _read_sample(path: Path) -> str:
    with path.open("rb") as handle:
        return handle.read(_SAMPLE_BYTES).decode("utf-8-sig", errors="replace")


def detect_delimiter(sample: str) -> str:
    """Pick `,`, `;` or tab. Falls back to the most frequent one in the header line."""
    try:
        return csv.Sniffer().sniff(sample, delimiters=",;\t").delimiter
    except csv.Error:
        header = sample.splitlines()[0] if sample else ""
        return max(",;\t", key=header.count)


def detect_decimal(sample: str, delimiter: str) -> str:
    """Decimal comma is only possible when the delimiter is not a comma (Indonesian Excel CSV)."""
    if delimiter != "," and _DECIMAL_COMMA.search(sample):
        return ","
    return "."


def _build_dataset(path: Path, frame: pd.DataFrame, options: dict[str, Any]) -> Dataset:
    frame = frame.copy()
    frame.columns = [str(c).strip() for c in frame.columns]
    duplicates = sorted({c for c in frame.columns if list(frame.columns).count(c) > 1})
    if duplicates:
        raise DataError("DATA_DUPLICATE_COLUMN", f"duplicate column names: {', '.join(duplicates)}")

    digest = hashlib.sha1(path.read_bytes())
    digest.update(json.dumps(options, sort_keys=True).encode("utf-8"))
    columns = describe_columns(frame)
    meta = {
        "file": path.name,
        "rows": int(len(frame)),
        "columns": columns,
        "options": options,
    }
    return Dataset(id=f"d_{digest.hexdigest()[:12]}", frame=frame, meta=meta)


def describe_columns(frame: pd.DataFrame) -> list[dict[str, Any]]:
    """Name, type (numeric/text) and missing count of every column."""
    return [
        {
            "name": str(name),
            "type": "numeric" if pd.api.types.is_numeric_dtype(frame[name]) else "text",
            "missing": int(frame[name].isna().sum()),
        }
        for name in frame.columns
    ]


def _apply_missing_markers(frame: pd.DataFrame, markers: list[str]) -> pd.DataFrame:
    if not markers:
        return frame
    parsed: list[Any] = list(markers)
    for marker in markers:
        try:
            num = float(marker)
            parsed.append(num)
            if num.is_integer():
                parsed.append(int(num))
        except ValueError:
            pass
    return frame.replace(parsed, pd.NA)


def import_csv(
    path: Path,
    missing_markers: list[Any] | None = None,
    delimiter: str | None = None,
    decimal: str | None = None,
) -> Dataset:
    """Read a delimited text file. `missing_markers` (e.g. -99) become missing values."""
    if not path.is_file():
        raise DataError("DATA_FILE_NOT_FOUND", f"file not found: {path}")
    sample = _read_sample(path)
    sep = delimiter or detect_delimiter(sample)
    dec = decimal or detect_decimal(sample, sep)
    markers = [str(m) for m in (missing_markers or [])]
    try:
        frame = pd.read_csv(
            path,
            sep=sep,
            decimal=dec,
            na_values=markers,
            encoding="utf-8-sig",
            skipinitialspace=True,
        )
    except (pd.errors.ParserError, UnicodeDecodeError, ValueError) as exc:
        raise DataError("DATA_PARSE_ERROR", f"could not read {path.name}", str(exc)) from exc
    options = {"delimiter": sep, "decimal": dec, "missing_markers": markers}
    return _build_dataset(path, frame, options)


def import_excel(
    path: Path,
    missing_markers: list[Any] | None = None,
    sheet: str | int | None = None,
    header_row: int = 0,
) -> Dataset:
    """Read an Excel (.xlsx/.xls) workbook."""
    if not path.is_file():
        raise DataError("DATA_FILE_NOT_FOUND", f"file not found: {path}")
    markers = [str(m) for m in (missing_markers or [])]
    try:
        xl = pd.ExcelFile(path)
        sheets = list(xl.sheet_names)
        active_sheet = sheet if sheet is not None else (sheets[0] if sheets else 0)
        frame = pd.read_excel(
            xl,
            sheet_name=active_sheet,
            header=max(0, int(header_row)),
            na_values=markers,
        )
    except Exception as exc:  # noqa: BLE001
        raise DataError("DATA_PARSE_ERROR", f"could not read {path.name}", str(exc)) from exc
    # na_values only matches cells read as text; numeric cells (-99) need an explicit replace.
    frame = _apply_missing_markers(frame, markers)
    options = {
        "sheet": active_sheet,
        "sheets": sheets,
        "header_row": max(0, int(header_row)),
        "missing_markers": markers,
    }
    return _build_dataset(path, frame, options)


def import_sav(path: Path, missing_markers: list[Any] | None = None) -> Dataset:
    """Read an SPSS (.sav) file via pyreadstat."""
    if not path.is_file():
        raise DataError("DATA_FILE_NOT_FOUND", f"file not found: {path}")
    import pyreadstat

    markers = [str(m) for m in (missing_markers or [])]
    try:
        frame, meta = pyreadstat.read_sav(str(path))
    except Exception as exc:  # noqa: BLE001
        raise DataError("DATA_PARSE_ERROR", f"could not read {path.name}", str(exc)) from exc
    frame = _apply_missing_markers(frame, markers)
    vlabels = {
        str(col): {str(k): str(v) for k, v in mapping.items()}
        for col, mapping in (getattr(meta, "variable_value_labels", None) or {}).items()
    }
    clabels = {
        str(k): str(v)
        for k, v in (getattr(meta, "column_names_to_labels", None) or {}).items()
        if v
    }
    options: dict[str, Any] = {"missing_markers": markers}
    if vlabels:
        options["value_labels"] = vlabels
    if clabels:
        options["column_labels"] = clabels
    return _build_dataset(path, frame, options)


def import_data(
    path: Path,
    missing_markers: list[Any] | None = None,
    delimiter: str | None = None,
    decimal: str | None = None,
    sheet: str | int | None = None,
    header_row: int = 0,
) -> Dataset:
    """Dispatch data import by file extension (.csv/.txt, .xlsx/.xls, .sav)."""
    suffix = path.suffix.lower()
    if suffix in {".xlsx", ".xls"}:
        return import_excel(
            path,
            missing_markers=missing_markers,
            sheet=sheet,
            header_row=header_row,
        )
    if suffix == ".sav":
        return import_sav(path, missing_markers=missing_markers)
    return import_csv(path, missing_markers=missing_markers, delimiter=delimiter, decimal=decimal)
