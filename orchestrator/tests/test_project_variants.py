"""Model variants (docs/10): stored in the project model and read back unchanged."""

from __future__ import annotations

from pathlib import Path

import jsonschema

from sematrix.project import open_project, save_project
from sematrix.rpc.schema import bundle

COMP = {"id": "COMP", "indicators": ["comp_1", "comp_2"], "mode": "reflective"}
CUSA = {"id": "CUSA", "indicators": ["cusa"], "mode": "single_item"}
LAYOUT = {"COMP": {"x": 0, "y": 0}, "CUSA": {"x": 200, "y": 0}}


def _model_with_variants() -> dict:
    with_path = {
        "constructs": [COMP, CUSA],
        "paths": [{"from": "COMP", "to": "CUSA"}],
        "layout": LAYOUT,
    }
    without_path = {"constructs": [COMP, CUSA], "paths": [], "layout": LAYOUT}
    return {
        **without_path,
        "variants": [
            {"id": "v1", "name": "Model 1", **with_path},
            {"id": "v2", "name": "Model 1 (salinan)", **without_path},
        ],
        "active_variant": "v2",
        "result_variants": {"r-1": "v1"},
    }


def test_variants_round_trip(tmp_path: Path) -> None:
    model = _model_with_variants()
    path = tmp_path / "variants.semproj"
    save_project(
        path,
        project_uuid=None,
        expected_revision=None,
        overwrite=True,
        dataset=None,
        model=model,
        results=[],
        narrative=None,
    )
    assert open_project(path)["model"] == model


def test_variants_match_the_project_model_schema() -> None:
    jsonschema.Draft202012Validator(bundle({"$ref": "#/$defs/ProjectModel"})).validate(
        _model_with_variants()
    )


def test_project_without_variants_still_valid() -> None:
    jsonschema.Draft202012Validator(bundle({"$ref": "#/$defs/ProjectModel"})).validate(
        {"constructs": [COMP], "paths": [], "layout": {}}
    )
