"""What a Result was computed from (CLAUDE.md principle 5).

`inputs` lets the app tell a current Result from a stale one (also after save and reopen) and
lets export/r_code.py write a script that reproduces the numbers.
"""

from __future__ import annotations

from datetime import UTC, datetime
from typing import Any

from sematrix.data.importers import Dataset

# Import options that change the values read from the file; labels are left out.
DATA_OPTIONS = ("delimiter", "decimal", "encoding", "sheet", "header_row", "missing_markers")
MODEL_FIELDS = ("constructs", "paths", "covariances", "moderations", "hypotheses", "groups")


def job_inputs(
    dataset: Dataset,
    model: dict[str, Any] | None = None,
    **extra: Any,
) -> dict[str, Any]:
    """The inputs of one job. `extra`: model2, pairs, demographics; None values are left out."""
    options = dataset.meta.get("options") or {}
    inputs: dict[str, Any] = {
        "dataset_id": dataset.id,
        "data_file": str(dataset.meta.get("file", "")),
        "data_options": {k: options[k] for k in DATA_OPTIONS if k in options},
    }
    if dataset.meta.get("transforms"):
        inputs["transforms"] = list(dataset.meta["transforms"])
    if model is not None:
        # Canvas positions do not change any number, so they are not part of the inputs.
        inputs["model"] = {k: model[k] for k in MODEL_FIELDS if k in model}
    inputs.update({k: v for k, v in extra.items() if v is not None})
    return inputs


def stamp(result: dict[str, Any], inputs: dict[str, Any]) -> dict[str, Any]:
    """Add the inputs and the time of the run to a fresh Result."""
    result["inputs"] = inputs
    result["created_at"] = datetime.now(UTC).isoformat()
    return result
