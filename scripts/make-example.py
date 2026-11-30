"""Build the example project `examples/corporate-reputation.semproj` (docs/18 panduan pengguna).

Corporate Reputation (Hair et al., 2022), full model: four formative drivers -> COMP, LIKE ->
CUSA -> CUSL. Runs the PLS algorithm and bootstrapping with the SmartPLS defaults (5000
subsamples, seed 1234) and adds the Indonesian Chapter IV draft. Needs R (r\\R-4.4.3) and
rworker\\renv\\library, like the validation tests:

    . .\\scripts\\dev-env.ps1
    .venv\\Scripts\\python scripts\\make-example.py
"""

from __future__ import annotations

import sys
from pathlib import Path

from sematrix.analysis import run_pls, run_pls_bootstrap
from sematrix.data.importers import import_data
from sematrix.jobs.rworker_client import RWorker
from sematrix.model.spec import ModelSpec
from sematrix.narrative.generator import generate_narrative
from sematrix.paths import rscript_path, rworker_dir
from sematrix.project import release_lock, save_project
from sematrix.result.provenance import job_inputs, stamp
from sematrix.settings import BootstrapSettings

REPO = Path(__file__).resolve().parents[1]
DATA = REPO / "validation" / "datasets" / "corp_rep.csv"
OUT = REPO / "examples" / "corporate-reputation.semproj"


def _items(prefix: str, n: int) -> list[str]:
    return [f"{prefix}{i}" for i in range(1, n + 1)]


CONSTRUCTS = [
    {"id": "QUAL", "indicators": _items("qual_", 8), "mode": "formative"},
    {"id": "PERF", "indicators": _items("perf_", 5), "mode": "formative"},
    {"id": "CSOR", "indicators": _items("csor_", 5), "mode": "formative"},
    {"id": "ATTR", "indicators": _items("attr_", 3), "mode": "formative"},
    {"id": "COMP", "indicators": _items("comp_", 3), "mode": "reflective"},
    {"id": "LIKE", "indicators": _items("like_", 3), "mode": "reflective"},
    {"id": "CUSA", "indicators": ["cusa"], "mode": "single_item"},
    {"id": "CUSL", "indicators": _items("cusl_", 3), "mode": "reflective"},
]
PATHS = [
    {"from": driver, "to": target}
    for driver in ("QUAL", "PERF", "CSOR", "ATTR")
    for target in ("COMP", "LIKE")
] + [
    {"from": "COMP", "to": "CUSA"},
    {"from": "COMP", "to": "CUSL"},
    {"from": "LIKE", "to": "CUSA"},
    {"from": "LIKE", "to": "CUSL"},
    {"from": "CUSA", "to": "CUSL"},
]


def main() -> int:
    dataset = import_data(DATA, missing_markers=[-99])
    inputs = job_inputs(dataset, {"constructs": CONSTRUCTS, "paths": PATHS})
    spec = ModelSpec.from_dict({"constructs": CONSTRUCTS, "paths": PATHS})
    with RWorker(rscript_path(), rworker_dir()) as worker:
        algorithm = stamp(run_pls(worker, dataset.frame, spec), inputs)
        boot = stamp(
            run_pls_bootstrap(worker, dataset.frame, spec, boot=BootstrapSettings()), inputs
        )
    results = [boot, algorithm]  # newest first, as the app lists them
    narrative = generate_narrative(results, language="id", apa_strict=True)
    OUT.parent.mkdir(parents=True, exist_ok=True)
    saved = save_project(
        OUT,
        project_uuid=None,
        expected_revision=None,
        overwrite=True,
        dataset=dataset,
        # No layout: the app places the constructs; "Rapikan" tidies them.
        model={"constructs": CONSTRUCTS, "paths": PATHS, "layout": {}},
        results=results,
        narrative={
            **narrative,
            "edited": False,
            "apa_strict": True,
            "source_ids": [r["result_id"] for r in results],
        },
    )
    release_lock(OUT)
    print(f"wrote {saved['path']} ({OUT.stat().st_size // 1024} KB)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
