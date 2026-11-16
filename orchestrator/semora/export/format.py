"""Number formatting for narratives and DOCX/XLSX export (ADR-021)."""

from __future__ import annotations

import math
from typing import Any


def format_num(value: Any, decimals: int = 3, decimal_sep: str = ".") -> str:
    """Format a number with fixed decimals. Returns empty string for non-finite/None."""
    if value is None or isinstance(value, bool):
        return ""
    try:
        num = float(value)
    except (TypeError, ValueError):
        return str(value)
    if not math.isfinite(num):
        return ""
    text = f"{num:.{decimals}f}"
    if float(text) == 0.0:
        text = text.lstrip("-")
    if decimal_sep != ".":
        text = text.replace(".", decimal_sep)
    return text


def format_pval(value: Any, apa_strict: bool = False, decimal_sep: str = ".") -> str:
    """Format a p-value: `0.000` (SmartPLS default) or `< 0.001` (APA strict)."""
    if value is None:
        return ""
    try:
        num = float(value)
    except (TypeError, ValueError):
        return str(value)
    if not math.isfinite(num):
        return ""
    if apa_strict and num < 0.001:
        return f"< 0{decimal_sep}001"
    return format_num(num, 3, decimal_sep)


def format_threshold(value: Any, decimal_sep: str = ".") -> str:
    """A cut-off as the literature writes it: 0.708, 0.85, 0.70, 3, 5 (ADR-021).

    Whole numbers >= 1 have no decimals; others keep 2 decimals, or 3 when the third is needed.
    """
    if value is None or isinstance(value, bool):
        return ""
    num = float(value)
    if num >= 1 and num.is_integer():
        return str(int(num))
    decimals = 2 if round(num, 2) == round(num, 3) else 3
    return format_num(num, decimals, decimal_sep)


def format_percent(share: Any, decimals: int = 1, decimal_sep: str = ".") -> str:
    """A share 0..1 as a percentage: 0.4567 -> "45.7%" (ADR-021)."""
    if share is None or isinstance(share, bool):
        return ""
    return f"{format_num(float(share) * 100, decimals, decimal_sep)}%"
