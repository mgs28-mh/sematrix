"""R sources of the worker stay pure ASCII (docs/22 sec 6).

A macOS app started from Finder runs R in the C locale; `source(f, encoding = "UTF-8")` then stops
at the first non-ASCII byte, so the functions after it are never defined (`cb_run` not found).
worker.R and the orchestrator set a UTF-8 LC_CTYPE, but this test keeps the files safe even if
that fails, and catches the problem on Windows CI, where the bug does not show.
"""

from __future__ import annotations

from pathlib import Path

import pytest

from sematrix.sysdirs import REPO_ROOT

RWORKER = REPO_ROOT / "rworker"
SOURCES = sorted(
    [RWORKER / "worker.R", RWORKER / ".Rprofile"]
    + list((RWORKER / "R").glob("*.R"))
    + list((RWORKER / "tests").rglob("*.R"))
)


def test_sources_are_found() -> None:
    assert len(SOURCES) > 10
    assert (RWORKER / "R" / "cb_estimate.R") in SOURCES


@pytest.mark.parametrize("path", SOURCES, ids=lambda p: p.relative_to(RWORKER).as_posix())
def test_r_source_is_ascii(path: Path) -> None:
    bad = [
        f"line {n}: {line.decode('utf-8', 'replace').strip()}"
        for n, line in enumerate(path.read_bytes().splitlines(), 1)
        if any(b > 127 for b in line)
    ]
    assert not bad, "non-ASCII characters (use f^2, sec 2, \\u00b2 in strings):\n" + "\n".join(bad)
