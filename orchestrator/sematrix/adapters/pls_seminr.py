"""ModelSpec -> request for the seminr-based R functions. The only module that knows their names."""

from __future__ import annotations

from pathlib import Path
from typing import Any

from sematrix.model.ids import IdMap
from sematrix.model.spec import ModelSpec
from sematrix.settings import BootstrapSettings, PlsSettings, PredictSettings

FN_ESTIMATE = "pls_estimate"
FN_BOOTSTRAP = "pls_bootstrap"
FN_PREDICT = "pls_predict"


def model_to_r(spec: ModelSpec, idmap: IdMap) -> dict[str, Any]:
    """Model with safe ids. `single_item` is a Mode A composite with one indicator in seminr."""
    return {
        "constructs": [
            {
                "id": idmap.construct_id(c.id),
                "indicators": [idmap.indicator_id(i) for i in c.indicators],
                "mode": "formative" if c.mode == "formative" else "reflective",
                **(
                    {
                        "higher_order": {
                            "children": [idmap.construct_id(k) for k in c.higher_order.children],
                            "method": c.higher_order.method,
                        }
                    }
                    if c.higher_order
                    else {}
                ),
            }
            for c in spec.constructs
        ],
        "paths": [
            {"from": idmap.construct_id(p.source), "to": idmap.construct_id(p.target)}
            for p in spec.structural_paths()
        ],
        **(
            {
                "covariances": [
                    {"a": idmap.indicator_id(cov.a), "b": idmap.indicator_id(cov.b)}
                    for cov in spec.covariances
                ]
            }
            if spec.covariances
            else {}
        ),
        "moderations": [
            {
                "iv": idmap.construct_id(m.iv),
                "moderator": idmap.construct_id(m.moderator),
                "term": idmap.construct_id(m.term),
                "method": m.method,
            }
            for m in spec.moderations
        ],
    }


def _request(
    spec: ModelSpec, idmap: IdMap, settings: dict[str, Any], data_path: Path
) -> dict[str, Any]:
    return {
        "data_path": data_path.as_posix(),
        "model": model_to_r(spec, idmap),
        "settings": settings,
    }


def estimate_request(
    spec: ModelSpec, idmap: IdMap, settings: PlsSettings, data_path: Path
) -> dict[str, Any]:
    """Arguments for fn `pls_estimate`. Every setting that affects numbers is explicit."""
    return _request(spec, idmap, settings.to_dict(), data_path)


def bootstrap_request(
    spec: ModelSpec,
    idmap: IdMap,
    settings: PlsSettings,
    boot: BootstrapSettings,
    data_path: Path,
) -> dict[str, Any]:
    """Arguments for fn `pls_bootstrap`. No core count: that is the worker's business."""
    return _request(spec, idmap, {**settings.to_dict(), **boot.to_dict()}, data_path)


def predict_request(
    spec: ModelSpec,
    idmap: IdMap,
    settings: PlsSettings,
    predict: PredictSettings,
    data_path: Path,
) -> dict[str, Any]:
    """Arguments for fn `pls_predict`."""
    return _request(spec, idmap, {**settings.to_dict(), **predict.to_dict()}, data_path)
