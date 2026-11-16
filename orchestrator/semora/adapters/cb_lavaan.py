"""ModelSpec -> request for lavaan CB-SEM R functions (ADR-028)."""

from __future__ import annotations

from pathlib import Path
from typing import Any

from semora.adapters.pls_seminr import model_to_r
from semora.model.ids import IdMap
from semora.model.spec import ModelSpec
from semora.settings import CbSettings

FN_CB_RUN = "cb_run"
FN_CB_INVARIANCE = "cb_invariance"


def cb_request(
    spec: ModelSpec,
    idmap: IdMap,
    settings: CbSettings,
    data_path: Path,
    lavaan_syntax: str | None = None,
) -> dict[str, Any]:
    """Arguments for fn `cb_run`."""
    model = model_to_r(spec, idmap)
    if lavaan_syntax:
        model["lavaan_syntax"] = lavaan_syntax
    return {
        "data_path": data_path.as_posix(),
        "model": model,
        "settings": settings.to_dict(),
    }


def cb_invariance_request(
    spec: ModelSpec,
    idmap: IdMap,
    settings: CbSettings,
    data_path: Path,
) -> dict[str, Any]:
    """Arguments for fn `cb_invariance`."""
    model = model_to_r(spec, idmap)
    assert spec.groups is not None
    model["groups"] = {
        "variable": "g000",
        "levels": [idmap.groups[lvl] for lvl in spec.groups.levels],
    }
    return {
        "data_path": data_path.as_posix(),
        "model": model,
        "settings": settings.to_dict(),
    }
