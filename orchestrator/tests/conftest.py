"""Keep pytest temp folders and engine job files inside the repo (never on drive C).

Same rule as scripts/dev-env.ps1, but set here so a run without that script stays on D.
"""

from __future__ import annotations

import os
from pathlib import Path

_CACHE = Path(__file__).resolve().parents[2] / ".cache"
os.environ.setdefault("PYTEST_DEBUG_TEMPROOT", str(_CACHE / "pytest"))
os.environ.setdefault("SEMORA_TMP", str(_CACHE / "tmp"))
os.environ.setdefault("SEMORA_WORK", str(_CACHE / "work"))
# Not setdefault: a developer's own team profile must not decide what the tests see.
os.environ["SEMORA_CONFIG"] = str(_CACHE / "pytest" / "no-team-profile")
Path(os.environ["PYTEST_DEBUG_TEMPROOT"]).mkdir(parents=True, exist_ok=True)
