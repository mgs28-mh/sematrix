"""Tests for interpret.recommend (docs/08)."""

from __future__ import annotations

from sematrix.interpret.recommend import generate_recommendations


def _fake_result(n: int = 80, min_path: float = 0.15, htmt_val: float = 0.89) -> dict:
    return {
        "n": n,  # where build_result puts it
        "tables": {
            "path_coefficients": {
                "kind": "list",
                "columns": ["from", "to", "value"],
                "data": [["COMP", "CUSA", 0.45], ["LIKE", "CUSA", min_path]],
            },
            "htmt": {
                "kind": "matrix",
                "index": ["COMP", "LIKE"],
                "columns": ["COMP", "LIKE"],
                "data": [[None, None], [htmt_val, None]],
            },
            "cross_loadings": {
                "kind": "matrix",
                "index": ["comp_1", "comp_2", "like_1"],
                "columns": ["COMP", "LIKE"],
                "data": [
                    [0.85, 0.30],
                    [0.81, 0.76],
                    [0.25, 0.88],
                ],
            },
        },
    }


def test_discriminant_identifies_highest_cross_loading() -> None:
    rec = generate_recommendations(_fake_result())
    assert len(rec["discriminant"]) == 1
    issue = rec["discriminant"][0]
    assert issue["construct_a"] == "LIKE"
    assert issue["construct_b"] == "COMP"
    assert issue["top_indicator"] == "comp_2"
    assert issue["top_cross_loading"] == 0.76


def test_sample_size_kock_hadaya_warning() -> None:
    rec = generate_recommendations(_fake_result(n=80, min_path=0.15))
    ss = rec["sample_size"]
    assert ss is not None
    assert ss["min_n_required"] == 275
    assert ss["adequate"] is False

    rec_ok = generate_recommendations(_fake_result(n=300, min_path=0.15))
    assert rec_ok["sample_size"]["adequate"] is True
