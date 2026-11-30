"""Hypothesis tests table (docs/08): one row per stated hypothesis, from the bootstrap tables.

Not a statistic: it looks up the bootstrap row of each hypothesis and applies the decision rule
of docs/08 / Hair et al. (2022, ch. 6):

    supported  <=>  p < alpha  and  (direction == "none"  or  sign(original) == direction)

alpha and tails are those the bootstrap ran with (ADR-014), so a one-tailed run gives one-tailed
p values here. Rows the bootstrap has no number for get decision "not_available".
"""

from __future__ import annotations

from typing import Any

from sematrix.model.ids import ROUTE_SEP
from sematrix.model.spec import Hypothesis, ModelSpec
from sematrix.result.catalog import load_catalog

TABLE = "hypothesis_tests"
_ARROW = " -> "


def _keyed(table: dict[str, Any] | None, key: Any) -> dict[tuple[str, ...], dict[str, Any]]:
    if not table:
        return {}
    cols = table["columns"]
    return {key(r): dict(zip(cols, r, strict=True)) for r in table["data"]}


def decide(p: float | None, original: float | None, direction: str, alpha: float) -> str:
    """Decision for one hypothesis (see module docstring)."""
    if p is None or original is None:
        return "not_available"
    if p >= alpha:
        return "not_supported"
    if direction == "positive" and original <= 0:
        return "not_supported"
    if direction == "negative" and original >= 0:
        return "not_supported"
    return "supported"


def _relation(h: Hypothesis, spec: ModelSpec) -> tuple[str, str]:
    """(table, key) of the bootstrap row that tests h, and the relation as shown."""
    if h.type == "moderation":
        m = next(m for m in spec.moderations if m.id == h.moderation)
        return "path", f"{m.term}{_ARROW}{m.dv}"
    if h.type == "direct":
        return "path", f"{h.path[0]}{_ARROW}{h.path[1]}"
    return "route", ROUTE_SEP.join(h.path)


def hypothesis_table(result: dict[str, Any], spec: ModelSpec) -> dict[str, Any] | None:
    """The hypothesis_tests table of a bootstrap Result, or None when no hypotheses are stated."""
    if not spec.hypotheses:
        return None
    tables = result["tables"]
    alpha = float(result["settings"].get("alpha", 0.05))
    paths = _keyed(
        tables.get("boot_path_coefficients") or tables.get("plsc_boot_path_coefficients"),
        lambda r: (f"{r[0]}{_ARROW}{r[1]}",),
    )
    routes = _keyed(
        tables.get("boot_specific_indirect") or tables.get("plsc_boot_specific_indirect"),
        lambda r: (r[0],),
    )
    data = []
    for h in spec.hypotheses:
        kind, relation = _relation(h, spec)
        row = (paths if kind == "path" else routes).get((relation,)) or {}
        stats = [row.get(k) for k in ("original", "stdev", "t", "p", "ci_lo", "ci_hi")]
        decision = decide(row.get("p"), row.get("original"), h.direction, alpha)
        data.append([h.id, relation, h.type, h.direction, *stats, decision])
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
