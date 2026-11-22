"""Rule-based interpretation engine (docs/08-interpretation-narrative.md, ADR-022)."""

from __future__ import annotations

import math
from pathlib import Path
from typing import Any

import yaml

from semora.result.catalog import load_catalog
from semora.result.modes import construct_modes

_RULES_DIR = Path(__file__).parent / "rules"


def validate_profile_file(path: Path) -> list[str]:
    """Validate a custom YAML rule profile against the installed table catalog (W5.2)."""
    errors: list[str] = []
    if not path.is_file():
        return [f"Profile file not found: {path}"]
    try:
        data = yaml.safe_load(path.read_text(encoding="utf-8"))
    except Exception as exc:  # noqa: BLE001
        return [f"YAML parse error: {exc}"]
    if not isinstance(data, dict) or not isinstance(data.get("rules"), list):
        return ["Profile must be a mapping with a `rules` list"]
    catalog = load_catalog()
    for idx, rule in enumerate(data["rules"]):
        if not isinstance(rule, dict):
            errors.append(f"Rule #{idx + 1} is not a mapping")
            continue
        for req in ("id", "table", "column", "levels"):
            if req not in rule:
                errors.append(f"Rule #{idx + 1} missing required field `{req}`")
        tbl = rule.get("table")
        if isinstance(tbl, str) and tbl not in catalog:
            errors.append(f"Rule `{rule.get('id', idx + 1)}` references unknown table `{tbl}`")
    return errors


def load_profile(name: str = "hair2022") -> dict[str, Any]:
    """Load a YAML rule profile by name."""
    path = _RULES_DIR / f"{name}.yaml"
    if not path.is_file():
        raise FileNotFoundError(f"Unknown rule profile: {name}")
    data = yaml.safe_load(path.read_text(encoding="utf-8"))
    if not isinstance(data, dict) or not isinstance(data.get("rules"), list):
        raise ValueError(f"Invalid rule profile: {path}")
    return data


def _matches_level(value: float, level: dict[str, Any]) -> bool:
    test = abs(value) if level.get("abs") else value
    if "min" in level and test < float(level["min"]):
        return False
    if "min_exclusive" in level and test <= float(level["min_exclusive"]):
        return False
    if "max" in level and test > float(level["max"]):
        return False
    if "max_exclusive" in level and test >= float(level["max_exclusive"]):
        return False
    return True


def _eval_value(value: float, levels: list[dict[str, Any]]) -> dict[str, Any] | None:
    for level in levels:
        if _matches_level(value, level):
            return level
    return None


def level_for(value: float, levels: list[dict[str, Any]]) -> dict[str, Any] | None:
    """The level a value falls in; the narrative uses it so text and marks cannot disagree."""
    return _eval_value(value, levels)


def _with_plsc(rules: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Every PLS rule also reads the `plsc_` copy of its table (ADR-035)."""
    catalog = load_catalog()
    copies = [
        {**rule, "table": f"plsc_{rule['table']}"}
        for rule in rules
        if f"plsc_{rule['table']}" in catalog
    ]
    return [*rules, *copies]


def evaluate_result(result: dict[str, Any], profile_name: str = "hair2022") -> dict[str, Any]:
    """Evaluate every matching cell/row of an AnalysisResult against structured YAML rules."""
    profile = load_profile(profile_name)
    modes = construct_modes(result)
    tables: dict[str, Any] = result.get("tables", {})
    by_table: dict[str, list[dict[str, Any]]] = {}
    counts = {"pass": 0, "warn": 0, "fail": 0}

    for rule in _with_plsc(profile["rules"]):
        table_name = str(rule["table"])
        table = tables.get(table_name)
        if not isinstance(table, dict):
            continue
        levels = list(rule.get("levels", []))
        if rule.get("use_alpha"):
            alpha = float((result.get("settings") or {}).get("alpha", 0.05))
            levels = [
                {**level, "max_exclusive": alpha} if "max_exclusive" in level else level
                for level in levels
            ]
            rule = {**rule, "threshold": f"< {alpha:g}"}
        # Descriptive rules (effect sizes, significance) mark cells but are not quality checks:
        # they stay out of the pass/warn/fail summary.
        descriptive = bool(rule.get("descriptive", False))
        findings = by_table.setdefault(table_name, [])

        if table.get("kind") == "matrix":
            index = table.get("index", [])
            columns = table.get("columns", [])
            matrix_modes = rule.get("modes")
            for r_idx, row in enumerate(table.get("data", [])):
                row_label = index[r_idx] if r_idx < len(index) else str(r_idx)
                for c_idx, cell in enumerate(row):
                    if not isinstance(cell, int | float) or isinstance(cell, bool):
                        continue
                    if not math.isfinite(float(cell)):
                        continue
                    col_label = columns[c_idx] if c_idx < len(columns) else str(c_idx)
                    # A construct-by-construct matrix (HTMT): both constructs must qualify.
                    if matrix_modes and any(
                        modes.get(str(name), "reflective") not in matrix_modes
                        for name in (row_label, col_label)
                    ):
                        continue
                    matched = _eval_value(float(cell), levels)
                    if matched is None:
                        continue
                    status = str(matched["status"])
                    if not descriptive:
                        counts[status] = counts.get(status, 0) + 1
                    findings.append(
                        {
                            "rule_id": rule["id"],
                            "label": rule.get("label", rule["id"]),
                            "row": r_idx,
                            "col": c_idx,
                            "key": f"{row_label} <-> {col_label}",
                            "column": col_label,
                            "value": float(cell),
                            "status": status,
                            "hint": matched.get("hint", ""),
                            "threshold": rule.get("threshold", ""),
                            "source": rule.get("source", ""),
                            "descriptive": descriptive,
                        }
                    )
        else:
            columns = table.get("columns", [])
            target_col = str(rule.get("column", ""))
            if target_col not in columns:
                continue
            c_idx = columns.index(target_col)
            where = {str(k): v for k, v in (rule.get("where") or {}).items()}
            # `modes` limits a rule to constructs measured that way, e.g. loadings and AVE are
            # reflective criteria (Hair et al., 2022); unknown constructs count as reflective.
            allowed_modes = rule.get("modes")
            construct_col = columns.index("construct") if "construct" in columns else None
            for r_idx, row in enumerate(table.get("data", [])):
                if c_idx >= len(row):
                    continue
                # `where` limits a rule to some rows, e.g. {measure: SRMR} in model_fit.
                if any(k not in columns or row[columns.index(k)] != v for k, v in where.items()):
                    continue
                if allowed_modes and construct_col is not None:
                    mode = modes.get(str(row[construct_col]), "reflective")
                    if mode not in allowed_modes:
                        continue
                cell = row[c_idx]
                if not isinstance(cell, int | float) or isinstance(cell, bool):
                    continue
                if not math.isfinite(float(cell)):
                    continue
                matched = _eval_value(float(cell), levels)
                if matched is None:
                    continue
                status = str(matched["status"])
                if not descriptive:
                    counts[status] = counts.get(status, 0) + 1
                key_len = max(1, min(2, len(columns) - 1))
                key_parts = [str(v) for v in row[:key_len] if v is not None]
                findings.append(
                    {
                        "rule_id": rule["id"],
                        "label": rule.get("label", rule["id"]),
                        "row": r_idx,
                        "col": c_idx,
                        "key": " -> ".join(key_parts),
                        "column": target_col,
                        "value": float(cell),
                        "status": status,
                        "hint": matched.get("hint", ""),
                        "threshold": rule.get("threshold", ""),
                        "source": rule.get("source", ""),
                        "descriptive": descriptive,
                    }
                )

    return {"profile": profile_name, "summary": counts, "tables": by_table}
