"""CbSettings validation (docs/05 §2, ADR-039)."""

from __future__ import annotations

import pytest

from semora.errors import SemoraError
from semora.settings import CbSettings


def test_defaults_are_explicit() -> None:
    cb = CbSettings().to_dict()
    assert cb["estimator"] == "ML"
    assert cb["missing"] == "fiml"
    assert cb["ordered"] is False


def test_ordered_requires_wlsmv() -> None:
    assert CbSettings(estimator="WLSMV", ordered=True).ordered is True
    with pytest.raises(SemoraError) as err:
        CbSettings(estimator="ML", ordered=True)
    assert err.value.code == "SETTING_INVALID"


def test_unknown_estimator_rejected() -> None:
    with pytest.raises(SemoraError):
        CbSettings(estimator="GLS")  # type: ignore[arg-type]
