"""Unit tests for PLSc validation and derived tables (no R)."""

from __future__ import annotations

import pytest

from sematrix.errors import ModelError
from sematrix.model.spec import ModelSpec
from sematrix.model.validate import validate_plsc
from sematrix.result.hypotheses import hypothesis_table
from sematrix.result.mediation import mediation_table


def test_validate_plsc_rejects_moderation_and_hoc() -> None:
    mod = ModelSpec.from_dict(
        {
            "constructs": [
                {"id": "A", "indicators": ["a1", "a2"]},
                {"id": "M", "indicators": ["m1", "m2"]},
                {"id": "Y", "indicators": ["y1", "y2"]},
            ],
            "paths": [{"from": "A", "to": "Y"}],
            "moderations": [{"id": "M1", "moderator": "M", "path": ["A", "Y"]}],
        }
    )
    with pytest.raises(ModelError) as exc1:
        validate_plsc(mod)
    assert exc1.value.code == "MODEL_UNSUPPORTED"

    hoc = ModelSpec.from_dict(
        {
            "constructs": [
                {"id": "D1", "indicators": ["a1", "a2"]},
                {"id": "D2", "indicators": ["b1", "b2"]},
                {"id": "H", "higher_order": {"children": ["D1", "D2"]}},
                {"id": "Y", "indicators": ["y1", "y2"]},
            ],
            "paths": [{"from": "H", "to": "Y"}],
        }
    )
    with pytest.raises(ModelError) as exc2:
        validate_plsc(hoc)
    assert exc2.value.code == "MODEL_UNSUPPORTED"


def test_mediation_and_hypothesis_tables_work_with_plsc_boot() -> None:
    spec = ModelSpec.from_dict(
        {
            "constructs": [
                {"id": "A", "indicators": ["a1", "a2"]},
                {"id": "M", "indicators": ["m1", "m2"]},
                {"id": "Y", "indicators": ["y1", "y2"]},
            ],
            "paths": [
                {"from": "A", "to": "M"},
                {"from": "M", "to": "Y"},
                {"from": "A", "to": "Y"},
            ],
            "hypotheses": [
                {"id": "H1", "type": "direct", "path": ["A", "Y"], "direction": "positive"},
                {"id": "H2", "type": "indirect", "path": ["A", "M", "Y"], "direction": "positive"},
            ],
        }
    )
    cols_p = ["from", "to", "original", "mean", "stdev", "t", "p", "ci_lo", "ci_hi"]
    cols_s = ["route", "from", "to", "original", "mean", "stdev", "t", "p", "ci_lo", "ci_hi"]
    result = {
        "settings": {"alpha": 0.05},
        "tables": {
            "plsc_boot_path_coefficients": {
                "kind": "list",
                "columns": cols_p,
                "data": [["A", "Y", 0.30, 0.29, 0.05, 6.0, 0.0001, 0.20, 0.40]],
            },
            "plsc_boot_specific_indirect": {
                "kind": "list",
                "columns": cols_s,
                "data": [["A -> M -> Y", "A", "Y", 0.20, 0.19, 0.04, 5.0, 0.0002, 0.12, 0.28]],
            },
        },
    }
    med = mediation_table(result)
    assert med is not None
    assert med["data"][0][-1] == "complementary"

    hyp = hypothesis_table(result, spec)
    assert hyp is not None
    assert [row[-1] for row in hyp["data"]] == ["supported", "supported"]
