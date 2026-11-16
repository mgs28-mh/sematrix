"""R worker output -> Result (docs/09-rpc-api.md). Maps safe ids back; computes no statistics."""

from __future__ import annotations

import re
import uuid
from typing import Any

from semora import __version__
from semora.errors import ResultError
from semora.model.ids import IdMap
from semora.model.spec import ModelSpec
from semora.result.catalog import check_table


def _name(idmap: IdMap, safe_id: Any, table: str) -> str:
    try:
        return idmap.name_of(str(safe_id))
    except KeyError as exc:
        raise ResultError("RESULT_UNKNOWN_ID", f"{table}: unknown id {safe_id}") from exc


def normalize_table(name: str, raw: dict[str, Any], idmap: IdMap) -> dict[str, Any]:
    """Validate one table against the catalog and replace safe ids by original names."""
    definition = check_table(name, raw)
    meta = {
        "format": definition.format,
        "source": definition.source,
        "source_fn": definition.source_fn,
        "title": definition.title,
        "group": definition.group,
        "status": definition.status,
        "status_note": definition.status_note,
    }
    if definition.kind == "list":
        id_positions = [definition.columns.index(c) for c in definition.id_columns]
        rows = []
        for row in raw["data"]:
            cells = list(row)
            for pos in id_positions:
                cells[pos] = _name(idmap, cells[pos], name)
            rows.append(cells)
        return {"kind": "list", "columns": list(definition.columns), "data": rows, "meta": meta}
    return {
        "kind": "matrix",
        "index": [_name(idmap, i, name) for i in raw["index"]],
        "columns": [_name(idmap, c, name) for c in raw["columns"]],
        "data": [list(row) for row in raw["data"]],
        "meta": meta,
    }


_CODED = re.compile(r"^\[([A-Z][A-Z0-9_]+)\] (.*)$", re.S)


def _warning(message: str) -> dict[str, Any]:
    """R warnings become R_WARNING; "[CODE] text" from our own R code keeps its stable code."""
    match = _CODED.match(str(message))
    if match:
        return {"code": match.group(1), "params": {"message": match.group(2)}}
    return {"code": "R_WARNING", "params": {"message": message}}


def build_result(
    kind: str,
    raw: dict[str, Any],
    idmap: IdMap,
    settings: dict[str, Any],
    versions: dict[str, Any],
    seed: int | None = None,
    spec: ModelSpec | None = None,
) -> dict[str, Any]:
    """Assemble a Result. Everything needed to reproduce the run is recorded in it.

    `constructs` records each construct's measurement mode, so interpretation and narrative
    apply reflective criteria (loadings, reliability, AVE) to reflective constructs only.
    """
    meta = raw.get("meta", {})
    tables = {name: normalize_table(name, table, idmap) for name, table in raw["tables"].items()}
    result: dict[str, Any] = {
        "result_id": f"r_{uuid.uuid4().hex}",
        "kind": kind,
        "app_version": __version__,
        "r_version": versions.get("r"),
        "r_packages": versions.get("packages", {}),
        "settings": settings,
        "seed": seed,
        "converged": meta.get("converged"),
        "iterations": meta.get("iterations"),
        "n": meta.get("n"),
        "n_original": meta.get("n_original"),
        "cells_replaced": meta.get("cells_replaced"),
        "run_info": {
            key: meta[key]
            # `missing`: missing-data method lavaan actually used (CB-SEM, cb_missing_method in R).
            for key in ("nboot_requested", "nboot", "chunks", "cores", "elapsed_seconds", "missing")
            if key in meta
        },
        "tables": tables,
        "warnings": [_warning(w) for w in raw.get("warnings", [])],
    }
    if spec is not None:
        result["constructs"] = [{"id": c.id, "mode": c.mode} for c in spec.constructs]
    return result
