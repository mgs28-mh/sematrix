"""Unit tests for MGA / MICOM ModelSpec, IdMap, and validation (no R)."""

from __future__ import annotations

import pytest

from sematrix.errors import ModelError
from sematrix.model.ids import IdMap
from sematrix.model.spec import ModelSpec
from sematrix.model.validate import validate_mga


def test_model_spec_and_idmap_groups() -> None:
    spec = ModelSpec.from_dict(
        {
            "constructs": [
                {"id": "A", "indicators": ["a1", "a2"]},
                {"id": "Y", "indicators": ["y1", "y2"]},
            ],
            "paths": [{"from": "A", "to": "Y"}],
            "groups": {"variable": "gender", "levels": ["Female", "Male"]},
        }
    )
    assert spec.groups is not None
    assert spec.groups.variable == "gender"
    assert spec.groups.levels == ("Female", "Male")

    idmap = IdMap.for_model(spec)
    assert idmap.groups == {"Female": "g01", "Male": "g02"}
    assert idmap.name_of("g01") == "Female"
    assert idmap.name_of("g02") == "Male"


def test_validate_mga_requires_groups_and_rejects_mod_hoc() -> None:
    no_groups = ModelSpec.from_dict(
        {
            "constructs": [
                {"id": "A", "indicators": ["a1", "a2"]},
                {"id": "Y", "indicators": ["y1", "y2"]},
            ],
            "paths": [{"from": "A", "to": "Y"}],
        }
    )
    with pytest.raises(ModelError) as exc:
        validate_mga(no_groups)
    assert exc.value.code == "MODEL_INVALID_GROUPS"

    one_level = ModelSpec.from_dict(
        {
            "constructs": [
                {"id": "A", "indicators": ["a1", "a2"]},
                {"id": "Y", "indicators": ["y1", "y2"]},
            ],
            "paths": [{"from": "A", "to": "Y"}],
            "groups": {"variable": "gender", "levels": ["Female"]},
        }
    )
    with pytest.raises(ModelError) as exc2:
        validate_mga(one_level)
    assert exc2.value.code == "MODEL_INVALID_GROUPS"
