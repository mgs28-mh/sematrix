"""Result table catalog (ADR-018): the shape every table must have."""

from __future__ import annotations

import json
from dataclasses import dataclass
from functools import cache
from pathlib import Path
from typing import Any

from sematrix.errors import ResultError

CATALOG_DIR = Path(__file__).parent / "catalog"


@dataclass(frozen=True)
class TableDef:
    table: str
    title: str
    group: str
    kind: str
    columns: tuple[str, ...]
    id_columns: tuple[str, ...]
    source: str
    source_fn: str
    format: str
    status: str = "r_only"
    status_note: str = ""
    # "id": matrix rows are constructs or indicators (safe ids, mapped back). "case": row numbers
    # of the data, which are not ids (lv_scores).
    index_kind: str = "id"


@cache
def load_catalog() -> dict[str, TableDef]:
    catalog: dict[str, TableDef] = {}
    for file in sorted(CATALOG_DIR.glob("*.json")):
        for raw in json.loads(file.read_text(encoding="utf-8")):
            catalog[raw["table"]] = TableDef(
                table=raw["table"],
                title=raw["title"],
                group=raw["group"],
                kind=raw["kind"],
                columns=tuple(raw.get("columns", ())),
                id_columns=tuple(raw.get("id_columns", ())),
                source=raw["source"],
                source_fn=raw["source_fn"],
                format=raw.get("format", "0.000"),
                status=raw.get("status", "r_only"),
                status_note=raw.get("status_note", ""),
                index_kind=raw.get("index_kind", "id"),
            )
    return catalog


def check_table(name: str, table: dict[str, Any]) -> TableDef:
    """Reject tables that are unknown or whose shape differs from the catalog."""
    definition = load_catalog().get(name)
    if definition is None:
        raise ResultError("RESULT_UNKNOWN_TABLE", f"table is not in the catalog: {name}")
    if table.get("kind") != definition.kind:
        raise ResultError("RESULT_SHAPE", f"{name}: expected kind {definition.kind}")
    if definition.kind == "list":
        if tuple(table.get("columns", ())) != definition.columns:
            raise ResultError("RESULT_SHAPE", f"{name}: columns differ from the catalog")
        width = len(definition.columns)
        if any(len(row) != width for row in table.get("data", [])):
            raise ResultError("RESULT_SHAPE", f"{name}: a row has the wrong number of cells")
    else:
        index, columns, data = table.get("index"), table.get("columns"), table.get("data")
        if (
            not isinstance(index, list)
            or not isinstance(columns, list)
            or not isinstance(data, list)
        ):
            raise ResultError("RESULT_SHAPE", f"{name}: matrix needs index, columns and data")
        if len(data) != len(index) or any(len(row) != len(columns) for row in data):
            raise ResultError("RESULT_SHAPE", f"{name}: matrix dimensions are inconsistent")
    return definition
