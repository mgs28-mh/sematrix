"""JSON Schemas of the RPC contract (docs/09). Source of truth for app/src/shared/rpc-schema.ts.

`types.json` holds shared definitions. In `methods.json` a bare `$ref` such as "Hello" names a
definition in types.json and "#/$defs/X" one of its own. `bundle()` turns any part into one
self-contained schema whose refs all point to "#/$defs/...".
"""

from __future__ import annotations

import json
from functools import cache
from pathlib import Path
from typing import Any

SCHEMA_DIR = Path(__file__).parent / "schemas"


@cache
def _load(name: str) -> dict[str, Any]:
    data: dict[str, Any] = json.loads((SCHEMA_DIR / name).read_text(encoding="utf-8"))
    return data


def _rewrite(node: Any) -> Any:
    if isinstance(node, dict):
        out = {k: _rewrite(v) for k, v in node.items()}
        ref = out.get("$ref")
        if isinstance(ref, str) and not ref.startswith("#"):
            out["$ref"] = f"#/$defs/{ref}"
        return out
    if isinstance(node, list):
        return [_rewrite(v) for v in node]
    return node


def definitions() -> dict[str, Any]:
    """Shared and method-local definitions, refs rewritten to #/$defs/..."""
    defs = dict(_load("types.json")["$defs"])
    for name, schema in _load("methods.json").get("$defs", {}).items():
        if name in defs:
            raise ValueError(f"definition {name} exists in both schema files")
        defs[name] = schema
    return {name: _rewrite(schema) for name, schema in defs.items()}


def methods() -> dict[str, dict[str, Any]]:
    """method -> {"params": schema, "result": schema} (refs rewritten)."""
    return {name: _rewrite(spec) for name, spec in _load("methods.json")["methods"].items()}


def notifications() -> dict[str, Any]:
    return {name: _rewrite(spec) for name, spec in _load("methods.json")["notifications"].items()}


def bundle(schema: dict[str, Any]) -> dict[str, Any]:
    """A self-contained draft 2020-12 schema for validating one part."""
    return {
        "$schema": "https://json-schema.org/draft/2020-12/schema",
        **schema,
        "$defs": definitions(),
    }
