"""Two Results side by side (docs/05 section 5): model A vs B, PLS vs PLSc, PLS vs CB-SEM.

Not a statistic: values are looked up and subtracted.

    difference = second - first
    large     <=>  |difference| > 0.10 (docs/05 section 5)

CB-SEM is compared on its standardized estimates, the scale of PLS coefficients and loadings.
"""

from __future__ import annotations

from typing import Any

LARGE_DIFFERENCE = 0.10

# section -> (table, key columns, value column); the first table a Result has is used.
Source = tuple[str, tuple[str, ...], str]
SECTIONS: dict[str, tuple[Source, ...]] = {
    "paths": (
        ("path_coefficients", ("from", "to"), "value"),
        ("plsc_path_coefficients", ("from", "to"), "value"),
        ("boot_path_coefficients", ("from", "to"), "original"),
        ("plsc_boot_path_coefficients", ("from", "to"), "original"),
        ("cb_paths", ("from", "to"), "std_all"),
    ),
    "loadings": (
        ("outer_loadings", ("indicator", "construct"), "value"),
        ("plsc_outer_loadings", ("indicator", "construct"), "value"),
        ("boot_outer_loadings", ("indicator", "construct"), "original"),
        ("plsc_boot_outer_loadings", ("indicator", "construct"), "original"),
        ("cb_loadings", ("indicator", "construct"), "std_all"),
    ),
    "r_squared": (
        ("r_squared", ("construct",), "r2"),
        ("plsc_r_squared", ("construct",), "r2"),
        ("cb_r2", ("construct",), "r2"),
    ),
    "composite_reliability": (
        ("reliability", ("construct",), "rho_c"),
        ("plsc_reliability", ("construct",), "rho_c"),
        ("cb_reliability", ("construct",), "cr"),
    ),
    "ave": (
        ("reliability", ("construct",), "ave"),
        ("plsc_reliability", ("construct",), "ave"),
        ("cb_reliability", ("construct",), "ave"),
    ),
}
JOIN = {"paths": " -> ", "loadings": " <- "}


def _values(result: dict[str, Any], section: str) -> dict[str, float]:
    tables = result.get("tables") or {}
    for name, keys, column in SECTIONS[section]:
        table = tables.get(name)
        if not table:
            continue
        columns = table["columns"]
        at = [columns.index(k) for k in keys]
        value_at = columns.index(column)
        found: dict[str, float] = {}
        for row in table["data"]:
            value = row[value_at]
            if isinstance(value, int | float) and not isinstance(value, bool):
                found[JOIN.get(section, "").join(str(row[i]) for i in at)] = float(value)
        return found
    return {}


def compare_results(first: dict[str, Any], second: dict[str, Any]) -> list[dict[str, Any]]:
    """One row per quantity that either Result has, in the order of the first."""
    rows: list[dict[str, Any]] = []
    for section in SECTIONS:
        a, b = _values(first, section), _values(second, section)
        for key in dict.fromkeys([*a, *b]):
            x, y = a.get(key), b.get(key)
            diff = y - x if x is not None and y is not None else None
            rows.append(
                {
                    "section": section,
                    "key": key,
                    "first": x,
                    "second": y,
                    "difference": diff,
                    "large": diff is not None and abs(diff) > LARGE_DIFFERENCE,
                }
            )
    return rows
