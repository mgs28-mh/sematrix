"""What Chapter IV says about a CB-SEM run (docs/08, ADR-028).

Reads tables and applies the rules of the interpretation profile; computes no statistic.
"""

from __future__ import annotations

from typing import Any

from sematrix.interpret.engine import level_for
from sematrix.result.modes import construct_modes

FIT_CHECKS = (("cfi", "CFI"), ("tli", "TLI"), ("rmsea", "RMSEA"), ("srmr", "SRMR"))


def _rows(table: dict[str, Any] | None) -> list[dict[str, Any]]:
    if not table or table.get("kind") != "list":
        return []
    return [dict(zip(table["columns"], row, strict=False)) for row in table["data"]]


def _num(value: Any) -> bool:
    return isinstance(value, int | float) and not isinstance(value, bool)


def cb_facts(
    result: dict[str, Any], tables: dict[str, Any], profile: dict[str, Any], th: dict[str, float]
) -> dict[str, Any]:
    """Facts for templates/cb_*.j2. `tables` are the Result's tables with traced numbers."""
    fit = {str(r["measure"]): r["value"] for r in _rows(tables.get("cb_fit_measures"))}
    fit.setdefault("pvalue_bollen_stine", None)
    for key in ("chisq", "pvalue"):
        fit.setdefault(key, None)
    rules = {rule["id"]: rule for rule in profile["rules"]}

    checks = []
    for key, label in FIT_CHECKS:
        value = fit.get(key)
        if value is None or not _num(value):
            continue
        rule = rules[f"cb.{key}"]
        passing = next(level for level in rule["levels"] if level["status"] == "pass")
        higher = "min" in passing
        level = level_for(float(value), rule["levels"])
        checks.append(
            {
                "label": label,
                "value": value,
                "status": level["status"] if level else "fail",
                "higher": higher,
                "cutoff": passing["min" if higher else "max"],
                "source": str(rule["source"]).replace(" (", ", ").replace(")", ""),
            }
        )

    modes = construct_modes(result)
    all_loadings = _rows(tables.get("cb_loadings"))
    # The loadings of a latent interaction (product indicators) are not a measurement criterion.
    own = [r for r in all_loadings if not modes or str(r["construct"]) in modes]
    items = {str(r["indicator"]) for r in own} - set(modes)
    loadings = [
        r
        for r in own
        if _num(r.get("std_all")) and modes.get(str(r["construct"]), "reflective") == "reflective"
    ]
    reliability = _rows(tables.get("cb_reliability"))
    for r in reliability:
        r["cr_ok"] = _num(r.get("cr")) and r["cr"] >= th["rel_min"]
        r["ave_ok"] = _num(r.get("ave")) and r["ave"] >= th["ave_min"]

    htmt = tables.get("cb_htmt") or {}
    pairs = [
        cell
        for name, row in zip(htmt.get("index", []), htmt.get("data", []), strict=False)
        for column, cell in zip(htmt.get("columns", []), row, strict=False)
        if _num(cell) and name != column
    ]
    settings = result.get("settings") or {}
    df = fit.get("df")
    error_covariances = [
        r
        for r in _rows(tables.get("cb_covariances"))
        if str(r.get("lhs")) in items and str(r.get("rhs")) in items
    ]
    return {
        "n": result.get("n", "?"),
        "estimator": settings.get("estimator", "ML"),
        "interaction": bool(result.get("moderation_methods")),
        "orthogonal": "orthogonal" in (result.get("moderation_methods") or ()),
        "missing": (result.get("run_info") or {}).get("missing"),
        "lavaan_version": (result.get("r_packages") or {}).get("lavaan", "?"),
        "bootstrapped": settings.get("se") == "bootstrap",
        "alpha": 0.05,  # lavaan's interval and test level, fixed in rworker/R/cb_estimate.R
        "fit": fit,
        "df": int(df) if df is not None and _num(df) else "?",
        "checks": checks,
        "loadings": loadings,
        "loading_min": float(
            next(x["min"] for x in rules["cb.loading"]["levels"] if x["status"] == "pass")
        ),
        "reliability": reliability,
        "htmt_max": max(pairs) if pairs else None,
        "paths": _rows(tables.get("cb_paths")),
        "error_covariances": error_covariances,
        "r2": _rows(tables.get("cb_r2")),
        "indirect": [
            r for r in _rows(tables.get("cb_defined")) if r.get("effect", None) == "indirect"
        ],
    }
