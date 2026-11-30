"""Mediation analysis table (docs/08): classification of each specific indirect effect.

Not a statistic: it combines significance decisions from the bootstrap tables, following
Zhao, Lynch & Chen (2010) as used by Hair et al. (2022, ch. 7):

    indirect sig.   direct sig.   sign(a*b*c) > 0   type
    yes             yes           yes               complementary   (partial mediation)
    yes             yes           no                competitive     (partial mediation)
    yes             no / no path  -                 indirect_only   (full mediation)
    no              yes           -                 direct_only     (no mediation)
    no              no / no path  -                 no_effect       (no mediation)

a*b*c = indirect effect x direct effect. "Significant" means p < alpha, with the alpha and
tails the bootstrap was run with (ADR-014), so the table agrees with the bootstrap tables.
"""

from __future__ import annotations

from typing import Any

from sematrix.result.catalog import load_catalog

TABLE = "mediation_analysis"


def _rows(table: dict[str, Any]) -> list[dict[str, Any]]:
    return [dict(zip(table["columns"], row, strict=True)) for row in table["data"]]


def classify(
    indirect_p: float | None, direct_p: float | None, product: float | None, alpha: float
) -> str:
    """Type of mediation for one route (see module docstring)."""
    indirect = indirect_p is not None and indirect_p < alpha
    direct = direct_p is not None and direct_p < alpha
    if indirect and direct:
        return "complementary" if product is not None and product > 0 else "competitive"
    if indirect:
        return "indirect_only"
    if direct:
        return "direct_only"
    return "no_effect"


def mediation_table(result: dict[str, Any]) -> dict[str, Any] | None:
    """The mediation_analysis table of a bootstrap Result, or None without mediation routes."""
    tables = result["tables"]
    specific = tables.get("boot_specific_indirect") or tables.get("plsc_boot_specific_indirect")
    if not specific or not specific["data"]:
        return None
    alpha = float(result["settings"].get("alpha", 0.05))
    path_tbl = tables.get("boot_path_coefficients") or tables.get("plsc_boot_path_coefficients")
    direct = {(r["from"], r["to"]): r for r in _rows(path_tbl)} if path_tbl else {}
    data = []
    for r in _rows(specific):
        d = direct.get((r["from"], r["to"]))
        direct_value = d["original"] if d else None
        direct_p = d["p"] if d else None
        product = (
            r["original"] * direct_value
            if r["original"] is not None and direct_value is not None
            else None
        )
        data.append(
            [
                r["route"],
                r["from"],
                r["to"],
                r["original"],
                r["p"],
                direct_value,
                direct_p,
                classify(r["p"], direct_p, product, alpha),
            ]
        )
    definition = load_catalog()[TABLE]
    return {
        "kind": "list",
        "columns": list(definition.columns),
        "data": data,
        "meta": {
            "format": definition.format,
            "source": definition.source,
            "source_fn": definition.source_fn,
            "title": definition.title,
            "group": definition.group,
            "status": definition.status,
            "status_note": definition.status_note,
        },
    }
