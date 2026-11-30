"""CbSettings validation (docs/05 §2, ADR-039)."""

from __future__ import annotations

import pytest

from sematrix.errors import SematrixError
from sematrix.settings import CbSettings


def test_defaults_are_explicit() -> None:
    cb = CbSettings().to_dict()
    assert cb["estimator"] == "ML"
    assert cb["missing"] == "fiml"
    assert cb["ordered"] is False
    assert cb["mimic"] == "lavaan"
    assert cb["std_lv"] is False
    assert cb["boot_ci_type"] == "perc"
    assert cb["information"] == "default"


def test_ordered_requires_wlsmv() -> None:
    assert CbSettings(estimator="WLSMV", ordered=True).ordered is True
    with pytest.raises(SematrixError) as err:
        CbSettings(estimator="ML", ordered=True)
    assert err.value.code == "SETTING_INVALID"


def test_unknown_estimator_rejected() -> None:
    with pytest.raises(SematrixError):
        CbSettings(estimator="BOGUS")  # type: ignore[arg-type]


def test_additional_estimators_and_pairwise() -> None:
    for est in ("MLM", "GLS", "ULS", "WLS", "DWLS"):
        cb = CbSettings(estimator=est)  # type: ignore[arg-type]
        assert cb.estimator == est
    assert CbSettings(estimator="MLM").se == "robust"
    assert CbSettings(estimator="DWLS", missing="pairwise").missing == "pairwise"
    with pytest.raises(SematrixError) as err:
        CbSettings(estimator="ML", missing="pairwise")
    assert err.value.code == "SETTING_INVALID"


def test_lisrel_conventions() -> None:
    """ADR-057: Wishart only with ML and listwise; the LISREL scaling replaces std.lv."""
    cb = CbSettings(missing="listwise", likelihood="wishart", lisrel=True)
    assert cb.to_dict()["likelihood"] == "wishart"
    assert CbSettings().to_dict()["likelihood"] == "normal"
    for bad in (
        {"likelihood": "wishart"},  # FIML by default
        {"likelihood": "wishart", "missing": "listwise", "estimator": "MLR"},
        {"likelihood": "bogus"},
        {"lisrel": True, "std_lv": True},
    ):
        with pytest.raises(SematrixError) as err:
            CbSettings(**bad)  # type: ignore[arg-type]
        assert err.value.code == "SETTING_INVALID", bad
