"""Unit tests for lavaan syntax translation (ADR-019). What R refuses: validation/test_review_w4."""

from __future__ import annotations

from typing import Any

import pytest

from sematrix.errors import ModelError
from sematrix.model.spec import ModelSpec
from sematrix.model.syntax import hide_names, parse_lavaan_via_r, to_lavaan_syntax
from sematrix.model.validate import validate_cb, validate_pls

F = {"id": "F", "indicators": ["x1", "x2", "x3"], "mode": "reflective"}
G = {"id": "G", "indicators": ["y1", "y2", "y3"], "mode": "reflective"}


def _spec(**model: Any) -> ModelSpec:
    return ModelSpec.from_dict({"constructs": [F, G], "paths": [], **model})


def test_hide_names_leaves_only_lavaan_words() -> None:
    hidden, names = hide_names("Puas =~ puas.1 + puas_2  # nama rahasia\nPuas ~ NA*Harga ! catatan")
    for secret in ("Puas", "puas", "Harga", "rahasia", "catatan"):
        assert secret not in hidden
    assert "NA*" in hidden
    assert set(names.values()) == {"Puas", "puas.1", "puas_2", "Harga"}


def test_hide_names_keeps_functions_numbers_and_block_headers() -> None:
    hidden, names = hide_names("group: 1\nF =~ start(0.5)*x1 + 1e2*x2\ngroup := a")
    assert hidden.startswith("group: 1")
    assert "start(0.5)*" in hidden and "1e2*" in hidden
    assert "group" in names.values()  # `group :=` is a user's parameter name


def test_parse_maps_the_safe_ids_back() -> None:
    class FakeR:
        def request(self, fn: str, args: dict[str, str]) -> dict[str, Any]:
            model = {
                "constructs": [
                    {"id": "v0001", "indicators": ["v0002", "v0003", "v0004"]},
                    {"id": "v0005", "indicators": ["v0006", "v0007", "v0008"]},
                ],
                "paths": [{"from": "v0001", "to": "v0005"}],
                "covariances": [{"a": "v0002", "b": "v0003"}],
            }
            return {"meta": {"model": model}}

    original = _spec(paths=[{"from": "F", "to": "G"}], covariances=[{"a": "x1", "b": "x2"}])
    parsed = parse_lavaan_via_r(FakeR(), to_lavaan_syntax(original))  # type: ignore[arg-type]
    assert [(c.id, c.indicators) for c in parsed.constructs] == [
        (c.id, c.indicators) for c in original.constructs
    ]
    assert parsed.paths == original.paths
    assert parsed.covariances == original.covariances


def test_to_lavaan_renders_covariances() -> None:
    assert "x1 ~~ x2" in to_lavaan_syntax(_spec(covariances=[{"a": "x1", "b": "x2"}]))


@pytest.mark.parametrize(
    ("model", "code"),
    [
        (
            {
                "paths": [{"from": "F", "to": "G"}],
                "moderations": [{"moderator": "H", "path": ["F", "G"]}],
            },
            "MODEL_SYNTAX_UNSUPPORTED",
        ),
        ({"constructs": [{"id": "Kepuasan kerja", "indicators": ["x1"]}]}, "MODEL_SYNTAX_NAME"),
        ({"constructs": [{"id": "F", "indicators": ["x-1"]}]}, "MODEL_SYNTAX_NAME"),
    ],
)
def test_to_lavaan_refuses_what_it_would_write_wrong(model: dict[str, Any], code: str) -> None:
    with pytest.raises(ModelError) as caught:
        to_lavaan_syntax(_spec(**model))
    assert caught.value.code == code


def test_validate_covariances_rules() -> None:
    paths = [{"from": "F", "to": "G"}]
    validate_cb(_spec(paths=paths, covariances=[{"a": "x1", "b": "x2"}]))
    with pytest.raises(ModelError) as pls_err:
        validate_pls(_spec(paths=paths, covariances=[{"a": "x1", "b": "x2"}]))
    assert pls_err.value.code == "MODEL_PLS_COVARIANCE"
    for bad, code in (
        ([{"a": "x1", "b": "x1"}], "MODEL_INVALID_COVARIANCE"),
        ([{"a": "x1", "b": "missing"}], "MODEL_INVALID_COVARIANCE"),
        ([{"a": "x1", "b": "x2"}, {"a": "x2", "b": "x1"}], "MODEL_DUPLICATE_COVARIANCE"),
    ):
        with pytest.raises(ModelError) as err:
            validate_cb(_spec(paths=paths, covariances=bad))
        assert err.value.code == code


def test_validate_rejects_symmetric_duplicate_moderations() -> None:
    from sematrix.model.spec import ModelSpec

    spec = ModelSpec.from_dict(
        {
            "constructs": [
                {"id": "A", "indicators": ["a1", "a2"], "mode": "reflective"},
                {"id": "B", "indicators": ["b1", "b2"], "mode": "reflective"},
                {"id": "Y", "indicators": ["y1", "y2"], "mode": "reflective"},
            ],
            "paths": [{"from": "A", "to": "Y"}, {"from": "B", "to": "Y"}],
            "moderations": [
                {"id": "M1", "moderator": "B", "path": ["A", "Y"]},
                {"id": "M2", "moderator": "A", "path": ["B", "Y"]},
            ],
        }
    )
    with pytest.raises(ModelError) as err:
        validate_cb(spec)
    assert err.value.code == "MODEL_INVALID_MODERATION"
