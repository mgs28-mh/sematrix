"""Hand-written AnalysisResult that uses catalog table names (see test_reporting.py)."""

from __future__ import annotations


def _meta(title: str, group: str) -> dict[str, str]:
    return {
        "title": title,
        "group": group,
        "format": "0.000",
        "source": "seminr",
        "source_fn": "test",
    }


def sample_result() -> dict[str, object]:
    return {
        "result_id": "r_test01",
        "kind": "pls.bootstrap",
        "n": 200,
        "app_version": "0.1.0",
        "r_version": "4.4.3",
        "r_packages": {"seminr": "2.6.0"},
        "settings": {"nboot": 5000},
        "seed": 123,
        "converged": True,
        "iterations": 6,
        "n_original": 200,
        "cells_replaced": 0,
        "run_info": {},
        "warnings": [],
        "tables": {
            "outer_loadings": {
                "kind": "list",
                "columns": ["indicator", "construct", "value"],
                "data": [["x1", "X", 0.85], ["x2", "X", 0.62], ["x3", "X", 0.35]],
                "meta": _meta("Outer loadings", "Final results"),
            },
            "reliability": {
                "kind": "list",
                "columns": ["construct", "alpha", "rho_a", "rho_c", "ave"],
                "data": [["X", 0.82, 0.84, 0.88, 0.71]],
                "meta": _meta("Construct reliability and validity", "Quality criteria"),
            },
            "htmt": {
                "kind": "matrix",
                "columns": ["X", "Y"],
                "index": ["X", "Y"],
                "data": [[None, None], [0.64, None]],
                "meta": _meta("HTMT", "Quality criteria"),
            },
            "r_squared": {
                "kind": "list",
                "columns": ["construct", "r2", "r2_adj"],
                "data": [["Y", 0.56, 0.55]],
                "meta": _meta("R-square", "Quality criteria"),
            },
            "boot_path_coefficients": {
                "kind": "list",
                "columns": ["from", "to", "original", "mean", "stdev", "t", "p"],
                "data": [["X", "Y", 0.51, 0.50, 0.08, 6.37, 0.0001]],
                "meta": _meta("Path coefficients", "Final results"),
            },
            "predict_mv": {
                "kind": "list",
                "columns": [
                    "indicator",
                    "construct",
                    "q2_predict",
                    "pls_rmse",
                    "pls_mae",
                    "lm_rmse",
                    "lm_mae",
                ],
                "data": [
                    ["y1", "Y", 0.31, 0.8, 0.6, 0.82, 0.61],
                    ["y2", "Y", 0.12, 0.9, 0.7, 0.9, 0.7],
                ],
                "meta": _meta("PLSpredict", "Final results"),
            },
        },
    }
