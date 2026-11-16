"""Bab IV / Results narrative generator (docs/08-interpretation-narrative.md).

Every number comes from the Results and is formatted by export/format.py (ADR-021). Thresholds
come from the interpretation profile (interpret/rules/<profile>.yaml): rule levels for the
values that also mark cells, `narrative.*_bands` for named effect sizes. Significance uses the
alpha and tails the bootstrap ran with (ADR-014). Templates only turn the prepared facts into
sentences.
"""

from __future__ import annotations

from pathlib import Path
from typing import Any

from jinja2 import Environment

from semora.export.format import format_num, format_percent, format_pval, format_threshold
from semora.interpret.engine import load_profile

_ENV = Environment(autoescape=False, trim_blocks=True, lstrip_blocks=True)
_TEMPLATES_DIR = Path(__file__).parent / "templates"


def _table_rows(table: dict[str, Any] | None) -> list[dict[str, Any]]:
    if not table or table.get("kind") != "list":
        return []
    cols = table.get("columns", [])
    return [dict(zip(cols, row, strict=False)) for row in table.get("data", [])]


def _is_num(v: Any) -> bool:
    return isinstance(v, int | float) and not isinstance(v, bool)


def _rule(profile: dict[str, Any], rule_id: str) -> dict[str, Any]:
    for rule in profile["rules"]:
        if rule["id"] == rule_id:
            return dict(rule)
    raise ValueError(f"profile {profile.get('name')} has no rule {rule_id}")


def _level(profile: dict[str, Any], rule_id: str, status: str, key: str) -> float:
    for level in _rule(profile, rule_id)["levels"]:
        if level.get("status") == status and key in level:
            return float(level[key])
    raise ValueError(f"rule {rule_id} has no {status} level with {key}")


def _loading_threshold(profile_name: str) -> float:
    """Pass level of the outer loading rule, so narrative and interpretation agree."""
    return _level(load_profile(profile_name), "pls.outer_loading", "pass", "min")


def thresholds(profile: dict[str, Any]) -> dict[str, float]:
    """Thresholds the text cites, read from the rule levels of the profile."""
    return {
        "loading_min": _level(profile, "pls.outer_loading", "pass", "min"),
        "rel_min": _level(profile, "pls.rho_c", "pass", "min"),
        "rel_max": _level(profile, "pls.rho_c", "pass", "max"),
        "ave_min": _level(profile, "pls.ave", "pass", "min"),
        "htmt_strict": _level(profile, "pls.htmt", "pass", "max_exclusive"),
        "htmt_liberal": _level(profile, "pls.htmt", "warn", "max_exclusive"),
        "vif_ideal": _level(profile, "pls.vif_inner", "pass", "max_exclusive"),
        "vif_max": _level(profile, "pls.vif_inner", "warn", "max_exclusive"),
        "srmr_max": _level(profile, "pls.srmr", "pass", "max_exclusive"),
    }


def band(value: float | None, bands: list[dict[str, Any]]) -> str | None:
    """Label of the first band whose lower limit `value` reaches (min >= or min_exclusive >)."""
    if value is None:
        return None
    for b in bands:
        if "min" in b and value < float(b["min"]):
            continue
        if "min_exclusive" in b and value <= float(b["min_exclusive"]):
            continue
        return str(b["label"])
    return None


def _merge(results: list[dict[str, Any]]) -> tuple[dict[str, Any], dict[str, Any]]:
    """Tables of all results (later ones win), and the bootstrap settings if any."""
    tables: dict[str, Any] = {}
    boot_settings: dict[str, Any] = {}
    for res in results:
        tables.update(res.get("tables", {}))
        if res.get("kind") == "pls.bootstrap":
            boot_settings = dict(res.get("settings", {}))
    return tables, boot_settings


def _facts(
    results: list[dict[str, Any]], profile: dict[str, Any], decimal_sep: str
) -> dict[str, Any]:
    tables, boot = _merge(results)
    th = thresholds(profile)
    bands = profile.get("narrative", {})
    pls_runs = [r for r in results if r.get("kind") in ("pls.run", "pls.bootstrap", "pls.predict")]
    meta = pls_runs[-1] if pls_runs else (results[-1] if results else {})
    alpha = float(boot.get("alpha", 0.05))
    tails = int(boot.get("tails", 2))

    loadings = [r for r in _table_rows(tables.get("outer_loadings")) if _is_num(r.get("value"))]
    low = [r for r in loadings if r["value"] < th["loading_min"]]
    reliability = _table_rows(tables.get("reliability"))
    for r in reliability:
        vals = [r.get(k) for k in ("alpha", "rho_a", "rho_c")]
        nums = [float(v) for v in vals if isinstance(v, int | float) and not isinstance(v, bool)]
        r["reliable"] = len(nums) == len(vals) and all(th["rel_min"] <= v for v in nums)
        r["redundant"] = any(v > th["rel_max"] for v in nums)
        r["ave_ok"] = _is_num(r.get("ave")) and r["ave"] >= th["ave_min"]

    htmt_vals = []
    htmt = tables.get("htmt")
    if isinstance(htmt, dict) and htmt.get("kind") == "matrix":
        htmt_vals = [float(c) for row in htmt.get("data", []) for c in row if _is_num(c)]

    vif_inner = [r for r in _table_rows(tables.get("vif_inner")) if _is_num(r.get("vif"))]
    r2_rows = _table_rows(tables.get("r_squared"))
    for r in r2_rows:
        r["band"] = band(r.get("r2"), bands.get("r2_bands", []))
    f2_rows = [r for r in _table_rows(tables.get("f_squared")) if _is_num(r.get("value"))]
    for r in f2_rows:
        r["band"] = band(r["value"], bands.get("f2_bands", []))
    q2 = [
        float(r["q2_predict"])
        for r in _table_rows(tables.get("predict_mv"))
        if _is_num(r.get("q2_predict"))
    ]

    boot_paths = _table_rows(tables.get("boot_path_coefficients"))
    if boot_paths:
        path_rows = [
            {
                "from": r["from"],
                "to": r["to"],
                "value": r["original"],
                "t": r["t"],
                "p": r["p"],
                "sig": _is_num(r["p"]) and r["p"] < alpha,
            }
            for r in boot_paths
        ]
    else:
        path_rows = [
            {
                "from": r["from"],
                "to": r["to"],
                "value": r["value"],
                "t": None,
                "p": None,
                "sig": None,
            }
            for r in _table_rows(tables.get("path_coefficients"))
        ]

    describe = _table_rows(tables.get("descriptives"))
    missing = _table_rows(tables.get("missing_summary"))
    skew = [abs(r["skewness"]) for r in describe if _is_num(r.get("skewness"))]
    kurt = [abs(r["excess_kurtosis"]) for r in describe if _is_num(r.get("excess_kurtosis"))]
    mardia = {r["measure"]: r for r in _table_rows(tables.get("mardia"))}

    profile_rows: dict[str, list[dict[str, Any]]] = {}
    for r in _table_rows(tables.get("frequencies")):
        profile_rows.setdefault(str(r["variable"]), []).append(r)

    packages = dict(meta.get("r_packages", {}))
    return {
        "n": meta.get("n", "?"),
        "r_version": meta.get("r_version", "?"),
        "seminr_version": packages.get("seminr", "?"),
        "packages": packages,
        "th": th,
        "alpha": alpha,
        "tails": tails,
        "loadings_total": len(loadings),
        "loadings_pass": len(loadings) - len(low),
        "loadings_low": [
            f"{r.get('indicator')} ({format_num(r['value'], 3, decimal_sep)})" for r in low
        ],
        "reliability": reliability,
        "htmt_max": max(htmt_vals) if htmt_vals else None,
        "vif_inner_max": max((r["vif"] for r in vif_inner), default=None),
        "r2_rows": r2_rows,
        "f2_rows": f2_rows,
        "predict_rows": bool(q2),
        "predict_min": min(q2) if q2 else None,
        "predict_max": max(q2) if q2 else None,
        "q2_band": band(min(q2), bands.get("q2_bands", [])) if q2 else None,
        "path_rows": path_rows,
        "hypotheses": _table_rows(tables.get("hypothesis_tests")),
        "mediation": _table_rows(tables.get("mediation_analysis")),
        "slopes": _table_rows(tables.get("simple_slopes")),
        "profile": profile_rows,
        "srmr": next(
            (
                r["estimated"]
                for r in _table_rows(tables.get("model_fit"))
                if r.get("measure") == "SRMR"
            ),
            None,
        ),
        "describe": {
            "items": len(describe),
            "rows": missing[0]["rows"] if missing else None,
            "complete": missing[0]["complete_rows"] if missing else None,
            "missing_cells": missing[0]["missing_cells"] if missing else None,
            "skew_max": max(skew) if skew else None,
            "kurt_max": max(kurt) if kurt else None,
            "mardia_skew_p": mardia.get("skewness", {}).get("p"),
            "mardia_kurt_p": mardia.get("kurtosis", {}).get("p"),
        }
        if describe
        else None,
    }


def generate_narrative(
    results: list[dict[str, Any]],
    language: str = "id",
    apa_strict: bool = False,
    decimal_sep: str = ".",
    profile_name: str = "hair2022",
) -> dict[str, str]:
    """Build a structured Chapter IV / Results narrative from one or more AnalysisResults."""
    profile = load_profile(profile_name)
    facts = _facts(results, profile, decimal_sep)
    tpl_name = "en.j2" if language == "en" else "id.j2"
    template = _ENV.from_string((_TEMPLATES_DIR / tpl_name).read_text(encoding="utf-8"))
    text = template.render(
        **facts,
        num=lambda v: format_num(v, 3, decimal_sep),
        num2=lambda v: format_num(v, 2, decimal_sep),
        thr=lambda v: format_threshold(v, decimal_sep),
        pct=lambda v: format_percent(v, 1, decimal_sep),
        pval=lambda v: format_pval(v, apa_strict=apa_strict, decimal_sep=decimal_sep),
    )
    return {"language": language, "text": text.strip()}
