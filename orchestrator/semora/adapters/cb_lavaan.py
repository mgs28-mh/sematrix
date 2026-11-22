"""ModelSpec -> request for lavaan CB-SEM R functions (ADR-028)."""

from __future__ import annotations

import re
from pathlib import Path
from typing import Any

from semora.adapters.pls_seminr import model_to_r
from semora.model.ids import IdMap
from semora.model.spec import ModelSpec
from semora.settings import CbSettings

FN_CB_RUN = "cb_run"
FN_CB_INVARIANCE = "cb_invariance"
FN_CB_COMPARE = "cb_compare"

_IDENT_RE = re.compile(r"\b[A-Za-z_][A-Za-z0-9_.]*\b")


def _translate_partial(expr: str, idmap: IdMap) -> str:
    def _sub(match: re.Match[str]) -> str:
        tok = match.group(0)
        if tok in idmap.constructs:
            return idmap.constructs[tok]
        if tok in idmap.indicators:
            return idmap.indicators[tok]
        return tok

    return _IDENT_RE.sub(_sub, expr)


def cb_request(
    spec: ModelSpec,
    idmap: IdMap,
    settings: CbSettings,
    data_path: Path,
) -> dict[str, Any]:
    """Arguments for fn `cb_run`."""
    model = model_to_r(spec, idmap)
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
    settings_dict = settings.to_dict()
    settings_dict["group_partial"] = [_translate_partial(p, idmap) for p in settings.group_partial]
    return {
        "data_path": data_path.as_posix(),
        "model": model,
        "settings": settings_dict,
    }


def cb_compare_request(
    spec1: ModelSpec,
    spec2: ModelSpec,
    idmap: IdMap,
    settings: CbSettings,
    data_path: Path,
) -> dict[str, Any]:
    """Arguments for fn `cb_compare`."""
    return {
        "data_path": data_path.as_posix(),
        "model1": model_to_r(spec1, idmap),
        "model2": model_to_r(spec2, idmap),
        "settings": settings.to_dict(),
    }
