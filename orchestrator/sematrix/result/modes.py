"""Measurement mode of each construct in a Result (reflective, formative, single_item).

Reflective criteria (outer loading >= 0.708, Cronbach's alpha, rho_A, rho_c, AVE) apply to
reflectively measured constructs only. Formative constructs are assessed through weights, VIF
and convergent (redundancy) validity, and a single-item construct has reliability 1 by
definition (Hair et al., 2022, ch. 4-5). No statistic is computed here.
"""

from __future__ import annotations

from collections import Counter
from typing import Any


def construct_modes(result: dict[str, Any]) -> dict[str, str]:
    """`{construct: mode}` from `result["constructs"]`.

    Results saved before the field existed fall back to the outer loadings: a construct with
    one indicator is `single_item`, others `reflective` (formative ones cannot be told apart).
    """
    recorded = result.get("constructs")
    if isinstance(recorded, list) and recorded:
        return {str(c["id"]): str(c["mode"]) for c in recorded if isinstance(c, dict)}
    table = result.get("tables", {}).get("outer_loadings")
    if not isinstance(table, dict) or "construct" not in table.get("columns", []):
        return {}
    col = table["columns"].index("construct")
    counts = Counter(str(row[col]) for row in table.get("data", []))
    return {name: "single_item" if n == 1 else "reflective" for name, n in counts.items()}


def reflective_only(rows: list[dict[str, Any]], modes: dict[str, str]) -> list[dict[str, Any]]:
    """Rows whose `construct` is reflective (or of unknown mode)."""
    return [r for r in rows if modes.get(str(r.get("construct")), "reflective") == "reflective"]
