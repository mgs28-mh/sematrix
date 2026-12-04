"""The R code shown to the user must reproduce the Result it is shown with (audit A7)."""

from __future__ import annotations

import os
import subprocess
from pathlib import Path
from typing import Any

import pandas as pd
import pytest

from sematrix import analysis
from sematrix.data.importers import import_data
from sematrix.data.transform import transform_dataset
from sematrix.export.r_code import r_script
from sematrix.jobs.rworker_client import RWorker
from sematrix.model.spec import ModelSpec
from sematrix.paths import rscript_path, rworker_dir
from sematrix.settings import BootstrapSettings, PlsSettings

DATA = Path(__file__).parent / "datasets" / "corp_rep.csv"


def _items(prefix: str, n: int) -> list[str]:
    return [f"{prefix}_{i}" for i in range(1, n + 1)]


BASE: list[dict[str, Any]] = [
    {"id": "COMP", "indicators": _items("comp", 3), "mode": "reflective"},
    {"id": "LIKE", "indicators": _items("like", 3), "mode": "reflective"},
    {"id": "CUSA", "indicators": ["cusa"], "mode": "single_item"},
    {"id": "CUSL", "indicators": _items("cusl", 3), "mode": "reflective"},
]
EDGES = [
    {"from": "COMP", "to": "CUSA"},
    {"from": "COMP", "to": "CUSL"},
    {"from": "LIKE", "to": "CUSA"},
    {"from": "LIKE", "to": "CUSL"},
    {"from": "CUSA", "to": "CUSL"},
]
MODELS: dict[str, dict[str, Any]] = {
    "reflective": {"constructs": BASE, "paths": EDGES},
    "formative": {
        "constructs": [
            {"id": "QUAL", "indicators": _items("qual", 8), "mode": "formative"},
            *BASE,
        ],
        "paths": [{"from": "QUAL", "to": "COMP"}, {"from": "QUAL", "to": "LIKE"}, *EDGES],
    },
    # The moderator's main effect on CUSL is added by the engine, so the script must add it too.
    "moderation": {
        "constructs": [
            *BASE,
            {"id": "Switching cost", "indicators": _items("switch", 4), "mode": "reflective"},
        ],
        "paths": [*EDGES, {"from": "Switching cost", "to": "CUSA"}],
        "moderations": [
            {
                "id": "M1",
                "moderator": "Switching cost",
                "path": ["CUSA", "CUSL"],
                "method": "orthogonal",
            }
        ],
    },
    "higher_order": {
        "constructs": [
            *BASE,
            {
                "id": "REP",
                "indicators": [],
                "mode": "formative",
                "higher_order": {"children": ["COMP", "LIKE"], "method": "two_stage"},
            },
        ],
        "paths": [
            {"from": "REP", "to": "CUSA"},
            {"from": "REP", "to": "CUSL"},
            {"from": "CUSA", "to": "CUSL"},
        ],
    },
}


def _execute(script: str, tmp_path: Path) -> dict[tuple[str, ...], float]:
    """Run the script as a user would, then read pls_model and, if there is one, the bootstrap."""
    out = tmp_path / "out.csv"
    probe = f"""
m <- pls_model$path_coef
rows <- list()
for (f in rownames(m)) for (t in colnames(m)) if (m[f, t] != 0)
  rows[[length(rows) + 1]] <- data.frame(what = "path", from = f, to = t, value = m[f, t])
if (exists("boot_model")) for (r in rows)
  rows[[length(rows) + 1]] <- data.frame(what = "sd", from = r$from, to = r$to,
    value = stats::sd(boot_model$boot_paths[r$from, r$to, ]))
utils::write.csv(do.call(rbind, rows), "{out.as_posix()}", row.names = FALSE)
"""
    file = tmp_path / "shown.R"
    file.write_text(
        script.replace('data_file <- "corp_rep.csv"', f'data_file <- "{DATA.as_posix()}"') + probe,
        encoding="utf-8",
    )
    done = subprocess.run(
        [str(rscript_path()), str(file)],
        cwd=rworker_dir(),
        env=os.environ.copy(),
        capture_output=True,
        timeout=600,
        check=False,
    )
    assert done.returncode == 0, done.stderr.decode(errors="replace")
    frame = pd.read_csv(out)
    return {(r.what, r._2, r.to): float(r.value) for r in frame.itertuples()}


def _with_inputs(result: dict[str, Any], model: dict[str, Any]) -> dict[str, Any]:
    dataset = import_data(DATA, ["-99"])
    result["inputs"] = {
        "dataset_id": dataset.id,
        "model": model,
        "data_file": dataset.meta["file"],
        "data_options": dataset.meta["options"],
    }
    return result


@pytest.mark.parametrize("missing", ["mean_replacement", "casewise"])
@pytest.mark.parametrize("name", list(MODELS))
def test_script_gives_the_same_paths(
    worker: RWorker, tmp_path: Path, name: str, missing: str
) -> None:
    model = MODELS[name]
    spec = ModelSpec.from_dict(model)
    data = import_data(DATA, ["-99"]).frame
    result = analysis.run_pls(worker, data, spec, PlsSettings(missing=missing))  # type: ignore[arg-type]
    script = r_script(_with_inputs(result, model))
    got = _execute(script, tmp_path)

    # The script works on safe ids, as the engine does (ADR-016).
    ids = {c.id: f"c{n:03d}" for n, c in enumerate(spec.constructs, 1)}
    for m in spec.moderations:
        ids[m.term] = f"{ids[m.iv]}*{ids[m.moderator]}"
    for source, target, value in result["tables"]["path_coefficients"]["data"]:
        assert got[("path", ids[source], ids[target])] == pytest.approx(value, abs=1e-6)


def test_bootstrap_script_gives_the_same_stdev(worker: RWorker, tmp_path: Path) -> None:
    model = MODELS["reflective"]
    spec = ModelSpec.from_dict(model)
    data = import_data(DATA, ["-99"]).frame
    boot = BootstrapSettings(nboot=200, seed=77)
    result = analysis.run_pls_bootstrap(worker, data, spec, boot=boot)
    got = _execute(r_script(_with_inputs(result, model)), tmp_path)
    ids = {c.id: f"c{n:03d}" for n, c in enumerate(spec.constructs, 1)}
    for row in result["tables"]["boot_path_coefficients"]["data"]:
        assert got[("sd", ids[row[0]], ids[row[1]])] == pytest.approx(row[4], abs=1e-6)


def test_filtered_data_gives_the_same_paths(worker: RWorker, tmp_path: Path) -> None:
    """ADR-062: the script repeats the case filter before the model (decimal comma, OR)."""
    model = MODELS["reflective"]
    spec = ModelSpec.from_dict(model)
    source = import_data(DATA, ["-99"])
    ops = [
        {
            "op": "filter",
            "combine": "any",
            "conditions": [
                {"column": "servicetype", "operator": "eq", "value": "1"},
                {"column": "cusa", "operator": "ge", "value": "6,5"},
            ],
        }
    ]
    filtered = transform_dataset(source, ops)
    assert 0 < len(filtered.frame) < len(source.frame)
    result = analysis.run_pls(worker, filtered.frame, spec, PlsSettings())
    result = _with_inputs(result, model)
    result["inputs"]["transforms"] = ops
    script = r_script(result)
    assert 'meets(raw[["cusa"]], ">=", "6,5")' in script
    got = _execute(script, tmp_path)
    ids = {c.id: f"c{n:03d}" for n, c in enumerate(spec.constructs, 1)}
    for source_id, target, value in result["tables"]["path_coefficients"]["data"]:
        assert got[("path", ids[source_id], ids[target])] == pytest.approx(value, abs=1e-6)
