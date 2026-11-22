"""Unit tests for two-way lavaan syntax translation (ADR-019)."""

from __future__ import annotations

import pytest

from semora.errors import ModelError
from semora.model.syntax import from_lavaan_syntax, to_lavaan_syntax


def test_lavaan_roundtrip() -> None:
    syntax = """
    visual =~ x1 + x2 + x3
    textual =~ x4 + x5 + x6
    textual ~ visual
    """
    spec = from_lavaan_syntax(syntax)
    assert spec.paradigm == "cb"
    assert len(spec.constructs) == 2
    assert len(spec.paths) == 1
    rendered = to_lavaan_syntax(spec)
    reparsed = from_lavaan_syntax(rendered)
    assert [c.id for c in reparsed.constructs] == ["visual", "textual"]
    assert reparsed.paths[0].source == "visual"
    assert reparsed.paths[0].target == "textual"


@pytest.mark.parametrize(
    "syntax",
    [
        "F =~ x1 + x2\nx1 ~~ x2",
        "F =~ x1 + x2\nG =~ y1 + y2\nG ~ b1*F\nind := b1*2",
        "F =~ x1 + x2\nx1 ~ 1",
        "F =~ 1*x1 + 0.5*x2",
        "F =~ x1 + x2\nG =~ y1 + y2\nG ~ b1*F",
        "F =~ x1 + x2\nG =~ y1 + y2\nH =~ F + G",
        "H =~ F + G\nF =~ x1 + x2\nG =~ y1 + y2",
    ],
)
def test_unsupported_lavaan_syntax_is_rejected(syntax: str) -> None:
    with pytest.raises(ModelError) as caught:
        from_lavaan_syntax(syntax)
    assert caught.value.code == "MODEL_SYNTAX_UNSUPPORTED"


def test_to_lavaan_renders_covariances() -> None:
    from semora.model.spec import ModelSpec

    spec = ModelSpec.from_dict(
        {
            "constructs": [
                {"id": "F", "indicators": ["x1", "x2", "x3"], "mode": "reflective"},
            ],
            "paths": [],
            "covariances": [{"a": "x1", "b": "x2"}],
        }
    )
    assert "x1 ~~ x2" in to_lavaan_syntax(spec)


def test_validate_covariances_rules() -> None:
    from semora.model.spec import ModelSpec
    from semora.model.validate import validate_cb, validate_pls

    base = {
        "constructs": [
            {"id": "F", "indicators": ["x1", "x2", "x3"], "mode": "reflective"},
            {"id": "G", "indicators": ["y1", "y2", "y3"], "mode": "reflective"},
        ],
        "paths": [{"from": "F", "to": "G"}],
    }
    validate_cb(ModelSpec.from_dict({**base, "covariances": [{"a": "x1", "b": "x2"}]}))
    with pytest.raises(ModelError) as pls_err:
        validate_pls(ModelSpec.from_dict({**base, "covariances": [{"a": "x1", "b": "x2"}]}))
    assert pls_err.value.code == "MODEL_UNSUPPORTED"
    for bad, code in (
        ([{"a": "x1", "b": "x1"}], "MODEL_INVALID_COVARIANCE"),
        ([{"a": "x1", "b": "missing"}], "MODEL_INVALID_COVARIANCE"),
        ([{"a": "x1", "b": "x2"}, {"a": "x2", "b": "x1"}], "MODEL_DUPLICATE_COVARIANCE"),
    ):
        with pytest.raises(ModelError) as err:
            validate_cb(ModelSpec.from_dict({**base, "covariances": bad}))
        assert err.value.code == code
