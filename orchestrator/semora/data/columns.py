"""Suggested measurement level of each column, for the preview after import (docs/06, W5.1).

A suggestion only: the user confirms it, and nothing is estimated from it.

    id        a running or unique identifier, or free text (names, timestamps, open answers)
    category  text with few distinct values, or a whole number with two values (1/2, 0/1)
    ordinal   whole numbers 0..10 with at most 10 distinct values (Likert)
    numeric   any other number
"""

from __future__ import annotations

import re

import pandas as pd

MAX_CATEGORIES = 30
_ID_NAME = re.compile(
    r"(id|no|no\.|nomor|nim|nik|nip|email|e-mail|nama|name|timestamp|responden|respondent"
    r"|id[ _]?responden|respondent[ _]?id|case[ _]?id)",
    re.IGNORECASE,
)


def suggest_kind(name: str, series: pd.Series) -> str:
    values = series.dropna()
    distinct = int(values.nunique())
    if _ID_NAME.fullmatch(name.strip()):
        return "id"
    if not pd.api.types.is_numeric_dtype(series):
        unique_each_row = len(values) > 10 and distinct == len(values)
        return "id" if unique_each_row or distinct > MAX_CATEGORIES else "category"
    if pd.api.types.is_bool_dtype(series):
        return "category"
    if values.empty:
        return "numeric"
    numbers = values.astype("float64")
    if not (numbers % 1 == 0).all():
        return "numeric"
    if len(values) > 10 and distinct == len(values):
        ordered = numbers.reset_index(drop=True)
        if (ordered.diff().dropna() == 1).all():
            return "id"
    if distinct == 2:
        return "category"
    if distinct <= 10 and numbers.min() >= 0 and numbers.max() <= 10:
        return "ordinal"
    return "numeric"
