"""The tables that accompany Chapter IV, in its order: on the page, in the DOCX and in the PDF."""

from __future__ import annotations

from typing import Any

from sematrix.result.selection import latest_per_kind, merged_tables

# The first one present of each group is used.
KEY_TABLES: list[tuple[str, ...]] = [
    ("descriptives",),
    ("outer_loadings", "plsc_outer_loadings"),
    ("reliability", "plsc_reliability"),
    ("htmt", "plsc_htmt"),
    ("vif_inner", "plsc_vif_inner"),
    ("r_squared", "plsc_r_squared"),
    ("f_squared", "plsc_f_squared"),
    (
        "hypothesis_tests",
        "boot_path_coefficients",
        "path_coefficients",
        "plsc_boot_path_coefficients",
        "plsc_path_coefficients",
    ),
    ("mediation_analysis",),
    ("simple_slopes",),
    ("cb_fit_measures",),
    ("cb_loadings",),
    ("cb_reliability",),
    ("cb_htmt",),
    ("cb_paths",),
    ("cb_covariances",),
    ("cb_defined",),
    ("cb_r2",),
    ("cb_invariance",),
    ("cb_latent_means",),
    ("cb_lrt",),
]


def report_results(results: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Newest of each kind. Next to PLS, PLSc must not lend its mediation or hypothesis table."""
    chosen = latest_per_kind(results)
    if any(str(r.get("kind")) in ("pls.run", "pls.bootstrap") for r in chosen):
        chosen = [r for r in chosen if not str(r.get("kind")).startswith("pls.plsc")]
    return chosen


def report_tables(results: list[dict[str, Any]]) -> list[tuple[str, dict[str, Any], Any]]:
    """(table name, table, result id) of each non-empty table the report shows."""
    merged = merged_tables(report_results(results))
    out: list[tuple[str, dict[str, Any], Any]] = []
    for group in KEY_TABLES:
        name = next((n for n in group if n in merged and isinstance(merged[n][0], dict)), None)
        if name is None:
            continue
        table, result_id = merged[name]
        if table.get("data"):
            out.append((name, table, result_id))
    return out
