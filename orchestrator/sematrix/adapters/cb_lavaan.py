"""ModelSpec -> request for lavaan CB-SEM R functions (ADR-028)."""

from __future__ import annotations

import re
from pathlib import Path
from typing import Any

from sematrix.adapters.pls_seminr import model_to_r
from sematrix.errors import ModelError
from sematrix.model.ids import IdMap
from sematrix.model.spec import ModelSpec
from sematrix.settings import CbSettings

FN_CB_RUN = "cb_run"
FN_CB_INVARIANCE = "cb_invariance"
FN_CB_COMPARE = "cb_compare"

_LOADING_RE = re.compile(r"(.+?)\s*=~\s*(.+)")
_INTERCEPT_RE = re.compile(r"(.+?)\s*~\s*1")


def partial_parameter(entry: str, spec: ModelSpec, idmap: IdMap, settings: CbSettings) -> str:
    """One freed parameter (`X =~ item` or `item ~ 1`) as lavaan `group.partial` under safe ids.

    Anything else is refused: lavaan ignores a group.partial entry it does not know, and an
    untranslated name would reach R (ADR-016).
    """
    text = entry.strip()
    if loading := _LOADING_RE.fullmatch(text):
        name, member = loading.groups()
        construct = next((c for c in spec.constructs if c.id == name), None)
        if construct is not None:
            higher = construct.higher_order
            members = higher.children if higher else construct.indicators
            if member in members:
                if member == members[0] and not settings.std_lv:
                    raise ModelError(
                        "CB_PARTIAL_MARKER",
                        f"{text}: the first loading is fixed to 1 and cannot be freed",
                    )
                to_safe = idmap.construct_id if higher else idmap.indicator_id
                return f"{idmap.construct_id(name)} =~ {to_safe(member)}"
    elif intercept := _INTERCEPT_RE.fullmatch(text):
        item = intercept.group(1)
        if item in spec.indicator_names() and not settings.ordered:
            return f"{idmap.indicator_id(item)} ~ 1"
    raise ModelError("CB_PARTIAL_INVALID", f"not a loading or intercept of this model: {text}")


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
    settings_dict["group_partial"] = [
        partial_parameter(entry, spec, idmap, settings) for entry in settings.group_partial
    ]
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
