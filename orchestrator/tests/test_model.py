"""Unit tests that need no R: ModelSpec validation, safe ids, settings, catalog, normalization."""

from __future__ import annotations

from pathlib import Path
from typing import Any

import pytest

from sematrix.adapters.pls_seminr import estimate_request
from sematrix.errors import ModelError, ResultError, SematrixError
from sematrix.model.ids import IdMap
from sematrix.model.spec import ModelSpec
from sematrix.model.validate import validate_pls
from sematrix.result.catalog import load_catalog
from sematrix.result.normalize import normalize_table
from sematrix.settings import PlsSettings


def model(
    constructs: list[dict[str, Any]] | None = None, paths: list[dict[str, str]] | None = None
) -> ModelSpec:
    return ModelSpec.from_dict(
        {
            "constructs": constructs
            or [
                {"id": "A", "indicators": ["a1", "a2"]},
                {"id": "B", "indicators": ["b1", "b2"], "mode": "formative"},
                {"id": "C", "indicators": ["c1"], "mode": "single_item"},
            ],
            "paths": paths
            if paths is not None
            else [{"from": "A", "to": "B"}, {"from": "B", "to": "C"}],
        }
    )


def test_valid_model_passes() -> None:
    validate_pls(model())


@pytest.mark.parametrize(
    ("spec", "code"),
    [
        (
            model(
                paths=[{"from": "A", "to": "B"}, {"from": "B", "to": "C"}, {"from": "C", "to": "A"}]
            ),
            "MODEL_CYCLE",
        ),
        (
            model(
                paths=[{"from": "A", "to": "A"}, {"from": "A", "to": "B"}, {"from": "B", "to": "C"}]
            ),
            "MODEL_CYCLE",
        ),
        (model(paths=[{"from": "A", "to": "X"}]), "MODEL_UNKNOWN_CONSTRUCT"),
        (model(paths=[{"from": "A", "to": "B"}]), "MODEL_UNCONNECTED"),
        (model(paths=[]), "MODEL_NO_PATHS"),
        (
            model(
                constructs=[{"id": "A", "indicators": []}, {"id": "B", "indicators": ["b1"]}],
                paths=[{"from": "A", "to": "B"}],
            ),
            "MODEL_NO_INDICATORS",
        ),
        (
            model(
                constructs=[{"id": "A", "indicators": ["x"]}, {"id": "B", "indicators": ["x"]}],
                paths=[{"from": "A", "to": "B"}],
            ),
            "MODEL_DUPLICATE_INDICATOR",
        ),
        (
            model(
                constructs=[{"id": "A", "indicators": ["a"]}, {"id": "A", "indicators": ["b"]}],
                paths=[{"from": "A", "to": "A"}],
            ),
            "MODEL_DUPLICATE_CONSTRUCT",
        ),
        (
            model(
                constructs=[
                    {"id": "A", "indicators": ["a", "b"], "mode": "single_item"},
                    {"id": "B", "indicators": ["c"]},
                ],
                paths=[{"from": "A", "to": "B"}],
            ),
            "MODEL_SINGLE_ITEM",
        ),
    ],
)
def test_invalid_models_are_rejected(spec: ModelSpec, code: str) -> None:
    with pytest.raises(ModelError) as info:
        validate_pls(spec)
    assert info.value.code == code


def test_malformed_spec() -> None:
    with pytest.raises(ModelError) as info:
        ModelSpec.from_dict({"constructs": [{"indicators": ["a1"]}], "paths": []})
    assert info.value.code == "MODEL_MALFORMED"
    # A construct without indicators parses (it may be higher-order) but does not validate.
    spec = ModelSpec.from_dict({"constructs": [{"id": "A"}], "paths": []})
    with pytest.raises(ModelError) as missing:
        validate_pls(spec)
    assert missing.value.code == "MODEL_NO_INDICATORS"


def test_higher_order_validation() -> None:
    def hoc(children: list[str], paths: list[dict[str, str]]) -> ModelSpec:
        return ModelSpec.from_dict(
            {
                "constructs": [
                    {"id": "A", "indicators": ["a1", "a2"]},
                    {"id": "B", "indicators": ["b1", "b2"]},
                    {"id": "Y", "indicators": ["y1"], "mode": "single_item"},
                    {"id": "H", "higher_order": {"children": children}},
                ],
                "paths": paths,
            }
        )

    validate_pls(hoc(["A", "B"], [{"from": "H", "to": "Y"}]))
    for children, paths in [
        (["A"], [{"from": "H", "to": "Y"}]),  # one dimension
        (["A", "X"], [{"from": "H", "to": "Y"}]),  # unknown construct
        (["A", "B"], [{"from": "H", "to": "Y"}, {"from": "A", "to": "Y"}]),  # dimension on a path
    ]:
        with pytest.raises(ModelError) as info:
            validate_pls(hoc(children, paths))
        assert info.value.code == "MODEL_INVALID_HOC"


def test_safe_ids_hide_original_names() -> None:
    spec = model(
        constructs=[
            {"id": "Kualitas Produk", "indicators": ["KP 1", "3kp", "NA"]},
            {"id": "TRUE", "indicators": ["é 日本"]},
        ],
        paths=[{"from": "Kualitas Produk", "to": "TRUE"}],
    )
    idmap = IdMap.for_model(spec)
    request = estimate_request(spec, idmap, PlsSettings(), Path("C:/tmp/a b/data.parquet"))
    assert request["model"] == {
        "constructs": [
            {"id": "c001", "indicators": ["i0001", "i0002", "i0003"], "mode": "reflective"},
            {"id": "c002", "indicators": ["i0004"], "mode": "reflective"},
        ],
        "paths": [{"from": "c001", "to": "c002"}],
        "moderations": [],
    }
    assert request["settings"] == {
        "weighting": "path",
        "max_iter": 3000,
        "stop": 1e-7,
        "missing": "mean_replacement",
    }
    assert request["data_path"] == "C:/tmp/a b/data.parquet"
    assert idmap.name_of("i0004") == "é 日本" and idmap.name_of("c002") == "TRUE"


def test_settings_reject_unknown_values() -> None:
    with pytest.raises(SematrixError):
        PlsSettings(weighting="centroid")  # type: ignore[arg-type]
    with pytest.raises(SematrixError):
        PlsSettings(stop=0)


def test_catalog_entries_are_consistent() -> None:
    catalog = load_catalog()
    assert {"path_coefficients", "outer_loadings", "htmt", "algorithm"} <= set(catalog)
    for definition in catalog.values():
        assert definition.kind in ("list", "matrix")
        assert set(definition.id_columns) <= set(definition.columns)


def test_normalize_maps_ids_and_rejects_bad_shapes() -> None:
    idmap = IdMap.for_model(model())
    table = normalize_table(
        "path_coefficients",
        {"kind": "list", "columns": ["from", "to", "value"], "data": [["c001", "c002", 0.5]]},
        idmap,
    )
    assert table["data"] == [["A", "B", 0.5]]
    matrix = normalize_table(
        "htmt",
        {
            "kind": "matrix",
            "index": ["c001", "c002"],
            "columns": ["c001", "c002"],
            "data": [[None, None], [0.4, None]],
        },
        idmap,
    )
    assert matrix["index"] == ["A", "B"] and matrix["data"][1][0] == 0.4
    with pytest.raises(ResultError):
        normalize_table(
            "path_coefficients", {"kind": "list", "columns": ["from", "value"], "data": []}, idmap
        )
    with pytest.raises(ResultError):
        normalize_table("not_a_table", {"kind": "list", "columns": [], "data": []}, idmap)
    with pytest.raises(ResultError):
        normalize_table(
            "path_coefficients",
            {"kind": "list", "columns": ["from", "to", "value"], "data": [["zzz", "c002", 1.0]]},
            idmap,
        )


def test_moderation_ids_and_paths() -> None:
    spec = ModelSpec.from_dict(
        {
            "constructs": [
                {"id": "X", "indicators": ["x1"], "mode": "single_item"},
                {"id": "Y", "indicators": ["y1"], "mode": "single_item"},
                {"id": "W", "indicators": ["w1"], "mode": "single_item"},
            ],
            "paths": [{"from": "X", "to": "Y"}],
            "moderations": [{"moderator": "W", "path": ["X", "Y"]}],
        }
    )
    validate_pls(spec)
    idmap = IdMap.for_model(spec)
    model = estimate_request(spec, idmap, PlsSettings(), Path("d.parquet"))["model"]
    # moderator -> dv is added; the term "c001*c003" points at the dv.
    assert model["paths"] == [
        {"from": "c001", "to": "c002"},
        {"from": "c003", "to": "c002"},
        {"from": "c001*c003", "to": "c002"},
    ]
    assert model["moderations"] == [
        {"iv": "c001", "moderator": "c003", "term": "c001*c003", "method": "two_stage"}
    ]
    assert idmap.name_of("c001*c003") == "X x W"
    assert idmap.name_of("c001*c003_intxn") == "X x W"
    assert idmap.name_of("i0001*i0003") == "x1 x w1"
    assert idmap.name_of("c001|c003|c002") == "X -> W -> Y"


def test_mediation_classification() -> None:
    """Zhao et al. (2010); Hair et al. (2022, ch. 7)."""
    from sematrix.result.mediation import classify

    assert classify(0.01, 0.01, 0.2, 0.05) == "complementary"
    assert classify(0.01, 0.01, -0.2, 0.05) == "competitive"
    assert classify(0.01, 0.40, 0.2, 0.05) == "indirect_only"
    assert classify(0.01, None, None, 0.05) == "indirect_only"  # no direct path in the model
    assert classify(0.30, 0.01, 0.2, 0.05) == "direct_only"
    assert classify(0.30, 0.40, 0.2, 0.05) == "no_effect"
    assert classify(0.08, 0.40, 0.2, 0.10) == "indirect_only"  # alpha from the settings
