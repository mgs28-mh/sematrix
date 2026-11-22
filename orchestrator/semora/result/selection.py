"""Which Results a report (Chapter IV, DOCX) is written from.

A project keeps every run. A report uses one Result per kind: the newest. Results are passed
newest first (the app's order); `created_at` (result/provenance.py) decides when it is there.
Results without it were saved by older versions, so they count as older than stamped ones.
"""

from __future__ import annotations

from typing import Any


def newest_first(results: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Stable sort, newest first; equal or missing times keep the order they were given in."""
    return sorted(results, key=lambda r: str(r.get("created_at") or ""), reverse=True)


def latest_per_kind(results: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """The newest Result of each kind, newest first."""
    chosen: dict[str, dict[str, Any]] = {}
    for result in newest_first(results):
        chosen.setdefault(str(result.get("kind")), result)
    return list(chosen.values())


def merged_tables(results: list[dict[str, Any]]) -> dict[str, tuple[dict[str, Any], Any]]:
    """Table name -> (table, result_id); on a shared name the newer Result wins."""
    merged: dict[str, tuple[dict[str, Any], Any]] = {}
    for result in newest_first(results):
        for name, table in (result.get("tables") or {}).items():
            merged.setdefault(name, (table, result.get("result_id")))
    return merged
