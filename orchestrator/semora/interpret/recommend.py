"""Actionable model improvement recommendations (docs/08-interpretation-narrative.md)."""

from __future__ import annotations

import math
from dataclasses import replace
from pathlib import Path
from typing import Any

import pandas as pd

from semora.analysis import run_pls
from semora.jobs.rworker_client import RWorker
from semora.model.spec import Construct, ModelSpec
from semora.settings import PlsSettings


def _max_htmt(tables: dict[str, Any]) -> float | None:
    htmt = tables.get("htmt") or tables.get("plsc_htmt")
    if not isinstance(htmt, dict):
        return None
    vals: list[float] = []
    for row in htmt.get("data", []):
        for cell in row:
            if isinstance(cell, int | float) and not isinstance(cell, bool):
                val = float(cell)
                if math.isfinite(val):
                    vals.append(val)
    return max(vals) if vals else None


def _reliability_map(tables: dict[str, Any]) -> dict[str, tuple[float | None, float | None]]:
    rel = tables.get("construct_reliability") or tables.get("plsc_construct_reliability")
    if not isinstance(rel, dict):
        return {}
    cols = rel.get("columns", [])
    try:
        c_idx = cols.index("construct")
        rho_idx = cols.index("rho_c")
        ave_idx = cols.index("ave")
    except ValueError:
        return {}
    out: dict[str, tuple[float | None, float | None]] = {}
    for row in rel.get("data", []):
        rho = float(row[rho_idx]) if isinstance(row[rho_idx], int | float) else None
        ave = float(row[ave_idx]) if isinstance(row[ave_idx], int | float) else None
        out[str(row[c_idx])] = (rho, ave)
    return out


def _drop_indicator(spec: ModelSpec, construct_id: str, indicator: str) -> ModelSpec | None:
    new_constructs: list[Construct] = []
    changed = False
    for c in spec.constructs:
        if c.id == construct_id:
            remaining = tuple(i for i in c.indicators if i != indicator)
            if len(remaining) < 2:
                return None
            new_mode = c.mode
            new_constructs.append(replace(c, indicators=remaining, mode=new_mode))
            changed = True
        else:
            new_constructs.append(c)
    if not changed:
        return None
    return replace(spec, constructs=tuple(new_constructs))


def _discriminant_issues(
    tables: dict[str, Any], threshold: float
) -> list[dict[str, Any]]:
    htmt = tables.get("htmt") or tables.get("plsc_htmt")
    if not isinstance(htmt, dict):
        return []
    idx = htmt.get("index", [])
    cols = htmt.get("columns", [])
    cross = tables.get("cross_loadings") or tables.get("plsc_cross_loadings")
    cross_idx = cross.get("index", []) if isinstance(cross, dict) else []
    cross_cols = cross.get("columns", []) if isinstance(cross, dict) else []
    cross_data = cross.get("data", []) if isinstance(cross, dict) else []

    issues: list[dict[str, Any]] = []
    for r_i, row in enumerate(htmt.get("data", [])):
        for c_i, cell in enumerate(row):
            if not isinstance(cell, int | float) or isinstance(cell, bool):
                continue
            val = float(cell)
            if not math.isfinite(val) or val < threshold:
                continue
            ca = str(idx[r_i]) if r_i < len(idx) else str(r_i)
            cb = str(cols[c_i]) if c_i < len(cols) else str(c_i)
            top_ind: str | None = None
            top_val: float | None = None
            if ca in cross_cols and cb in cross_cols:
                ia, ib = cross_cols.index(ca), cross_cols.index(cb)
                for cr_i, cr_row in enumerate(cross_data):
                    va, vb = cr_row[ia], cr_row[ib]
                    if not (isinstance(va, int | float) and isinstance(vb, int | float)):
                        continue
                    # Highest off-own cross-loading magnitude between ca and cb
                    score = min(abs(float(va)), abs(float(vb)))
                    if top_val is None or score > top_val:
                        top_val = score
                        top_ind = str(cross_idx[cr_i]) if cr_i < len(cross_idx) else str(cr_i)
            issues.append(
                {
                    "construct_a": ca,
                    "construct_b": cb,
                    "htmt": val,
                    "threshold": threshold,
                    "top_indicator": top_ind,
                    "top_cross_loading": top_val,
                }
            )
    return issues


def _sample_size_check(result: dict[str, Any]) -> dict[str, Any] | None:
    tables = result.get("tables", {})
    paths = tables.get("path_coefficients") or tables.get("plsc_path_coefficients")
    if not isinstance(paths, dict):
        return None
    n_obs = (result.get("run_info") or {}).get("n")
    if not isinstance(n_obs, int | float) or n_obs <= 0:
        return None
    mags = [
        abs(float(row[2]))
        for row in paths.get("data", [])
        if len(row) >= 3 and isinstance(row[2], int | float) and float(row[2]) != 0.0
    ]
    if not mags:
        return None
    min_path = min(mags)
    # Kock & Hadaya (2018) inverse square root method: power = 0.80, alpha = 0.05 (two-tailed)
    min_n = math.ceil((2.486 / min_path) ** 2)
    return {
        "n": int(n_obs),
        "min_path": min_path,
        "min_n_required": int(min_n),
        "adequate": int(n_obs) >= int(min_n),
        "method": "Kock & Hadaya (2018) inverse square root (power 0.80, alpha 0.05)",
    }


def generate_recommendations(
    result: dict[str, Any],
    *,
    worker: RWorker | None = None,
    data: pd.DataFrame | None = None,
    spec: ModelSpec | None = None,
    settings: PlsSettings | None = None,
    tmp_dir: Path | None = None,
    loading_threshold: float = 0.708,
    htmt_threshold: float = 0.85,
    max_what_if: int = 5,
) -> dict[str, Any]:
    """Build what-if indicator-removal, discriminant, and sample-size recommendations."""
    tables = result.get("tables", {})
    what_if: list[dict[str, Any]] = []

    if worker is not None and data is not None and spec is not None:
        loadings = tables.get("outer_loadings") or tables.get("plsc_outer_loadings")
        rel_before = _reliability_map(tables)
        htmt_before = _max_htmt(tables)
        candidates: list[tuple[float, str, str]] = []
        if isinstance(loadings, dict):
            for row in loadings.get("data", []):
                if len(row) < 3 or not isinstance(row[2], int | float):
                    continue
                val = float(row[2])
                if abs(val) < loading_threshold:
                    candidates.append((abs(val), str(row[0]), str(row[1])))
        candidates.sort(key=lambda item: item[0])
        for _, ind, con in candidates[:max_what_if]:
            alt = _drop_indicator(spec, con, ind)
            if alt is None:
                continue
            alt_res = run_pls(worker, data, alt, settings=settings, tmp_dir=tmp_dir)
            alt_tables = alt_res.get("tables", {})
            rel_after = _reliability_map(alt_tables)
            htmt_after = _max_htmt(alt_tables)
            rho_b, ave_b = rel_before.get(con, (None, None))
            rho_a, ave_a = rel_after.get(con, (None, None))
            what_if.append(
                {
                    "indicator": ind,
                    "construct": con,
                    "loading": next(
                        float(r[2])
                        for r in loadings["data"]
                        if str(r[0]) == ind and str(r[1]) == con
                    ),
                    "ave_before": ave_b,
                    "ave_after": ave_a,
                    "rho_c_before": rho_b,
                    "rho_c_after": rho_a,
                    "max_htmt_before": htmt_before,
                    "max_htmt_after": htmt_after,
                }
            )

    return {
        "what_if": what_if,
        "discriminant": _discriminant_issues(tables, htmt_threshold),
        "sample_size": _sample_size_check(result),
    }
