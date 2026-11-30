"""ModelSpec -> request for the cSEM R functions (PLSc). The only module that knows their names."""

from __future__ import annotations

from pathlib import Path
from typing import Any

from sematrix.adapters.pls_seminr import model_to_r
from sematrix.model.ids import IdMap
from sematrix.model.spec import ModelSpec
from sematrix.settings import BootstrapSettings, PlsSettings, PredictSettings

FN_PLSC = "pls_plsc"
FN_PLSC_BOOTSTRAP = "pls_plsc_bootstrap"
FN_MGA = "pls_mga"
FN_REDUNDANCY = "pls_redundancy"
FN_CVPAT = "pls_cvpat"


def _request(
    spec: ModelSpec, idmap: IdMap, settings: dict[str, Any], data_path: Path
) -> dict[str, Any]:
    return {
        "data_path": data_path.as_posix(),
        "model": model_to_r(spec, idmap),
        "settings": settings,
    }


def plsc_request(
    spec: ModelSpec, idmap: IdMap, settings: PlsSettings, data_path: Path
) -> dict[str, Any]:
    """Arguments for fn `pls_plsc`."""
    return _request(spec, idmap, settings.to_dict(), data_path)


def plsc_bootstrap_request(
    spec: ModelSpec,
    idmap: IdMap,
    settings: PlsSettings,
    boot: BootstrapSettings,
    data_path: Path,
) -> dict[str, Any]:
    """Arguments for fn `pls_plsc_bootstrap`."""
    return _request(spec, idmap, {**settings.to_dict(), **boot.to_dict()}, data_path)


def mga_request(
    spec: ModelSpec,
    idmap: IdMap,
    settings: PlsSettings,
    boot: BootstrapSettings,
    data_path: Path,
) -> dict[str, Any]:
    """Arguments for fn `pls_mga`. Group variable & levels use safe ids (`g000`, `g01`, ...)."""
    model = model_to_r(spec, idmap)
    assert spec.groups is not None
    model["groups"] = {
        "variable": "g000",
        "levels": [idmap.groups[lvl] for lvl in spec.groups.levels],
    }
    return {
        "data_path": data_path.as_posix(),
        "model": model,
        "settings": {**settings.to_dict(), **boot.to_dict()},
    }


def redundancy_request(
    pairs: list[dict[str, Any]],
    idmap: IdMap,
    settings: PlsSettings,
    data_path: Path,
) -> dict[str, Any]:
    """Arguments for fn `pls_redundancy`."""
    mapped = [
        {
            "construct": idmap.constructs[p["construct"]],
            "indicators": [idmap.indicators[ind] for ind in p["indicators"]],
            "global_item": idmap.indicators[p["global_item"]],
        }
        for p in pairs
    ]
    return {
        "data_path": data_path.as_posix(),
        "pairs": mapped,
        "settings": settings.to_dict(),
    }


def cvpat_request(
    spec1: ModelSpec,
    spec2: ModelSpec,
    idmap: IdMap,
    settings: PlsSettings,
    predict: PredictSettings,
    data_path: Path,
) -> dict[str, Any]:
    """Arguments for fn `pls_cvpat`."""
    return {
        "data_path": data_path.as_posix(),
        "model": model_to_r(spec1, idmap),
        "model2": model_to_r(spec2, idmap),
        "settings": {**settings.to_dict(), **predict.to_dict()},
    }
