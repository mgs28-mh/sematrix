"""R worker output -> Result (docs/09-rpc-api.md). Maps safe ids back; computes no statistics."""

from __future__ import annotations

import re
import uuid
from typing import Any

from sematrix import __version__
from sematrix.errors import ResultError
from sematrix.model.ids import IdMap
from sematrix.model.spec import ModelSpec
from sematrix.result.catalog import check_table

# Raised whenever a fix changes numbers without a change of inputs. lib/currency.ts says which
# analyses need which revision to count as current; results without the field are revision 0.
#   1: ADR-055 (redundancy, MLR SE, latent means, second-order, latent interaction, LRT)
NUMBERS_REVISION = 1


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
        "index": [
            str(i) if definition.index_kind == "case" else _name(idmap, i, name)
            for i in raw["index"]
        ],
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


_SAFE_ID = re.compile(r"\b(?:c\d{3}|i\d{4}|g\d{2})\b")


def unmap_safe_ids(text: str, idmap: IdMap) -> str:
    """Replace safe ids (`c001`, `i0001`, `g01`) in a message with the user's names."""
    known = {
        safe: name
        for mapping in (idmap.indicators, idmap.constructs, idmap.groups)
        for name, safe in mapping.items()
    }
    return _SAFE_ID.sub(lambda m: known.get(m.group(0), m.group(0)), text)


def _warnings(messages: list[Any], idmap: IdMap) -> list[dict[str, Any]]:
    """Each warning once, with the user's names instead of the safe ids (ADR-016)."""
    readable = dict.fromkeys(unmap_safe_ids(str(message), idmap) for message in messages)
    return [_warning(message) for message in readable]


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
        "numbers_revision": NUMBERS_REVISION,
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
        "warnings": _warnings(raw.get("warnings", []), idmap),
    }
    if spec is not None:
        result["constructs"] = [{"id": c.id, "mode": c.mode} for c in spec.constructs]
        if spec.moderations:
            result["moderation_methods"] = sorted({m.method for m in spec.moderations})
    return result
