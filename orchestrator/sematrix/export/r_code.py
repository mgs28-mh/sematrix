"""R script that reproduces a seminr Result (read-only "Kode R" block).

It is written from what the Result recorded (inputs and settings), never from the canvas, and
mirrors rworker/R: prepare.R, pls_estimate.R (build_seminr_model), resample.R, pls_predict.R.
validation/test_r_code.py runs the script and compares it with the Result.

Every construct is `composite()`: seminr's `reflective()` would switch on PLSc and give other
numbers. Safe ids are kept (ADR-016) because seminr misreads some real column names.
"""

from __future__ import annotations

import json
import math
from pathlib import PureWindowsPath
from typing import Any

from sematrix.errors import SematrixError
from sematrix.model.ids import IdMap
from sematrix.model.spec import ModelSpec

SUPPORTED = ("pls.run", "pls.bootstrap", "pls.predict")


def _s(value: Any) -> str:
    """An R string literal. JSON escapes are valid R; non-ASCII stays as UTF-8."""
    return json.dumps(str(value), ensure_ascii=False)


def _vector(values: list[str]) -> str:
    return f"c({', '.join(_s(v) for v in values)})"


def _number(text: str) -> float | None:
    try:
        value = float(text)
    except ValueError:
        return None
    return value if math.isfinite(value) else None


def _read_data(inputs: dict[str, Any]) -> list[str]:
    options = inputs.get("data_options") or {}
    file = PureWindowsPath(str(inputs.get("data_file") or "data.csv"))
    markers = [str(m) for m in options.get("missing_markers") or []]
    lines = ["# 1. Data: change data_file to the full path of your file."]
    if file.suffix.lower() in (".xlsx", ".xls", ".sav"):
        lines.append(f"# The run used {_s(file.name)}. Save it as UTF-8 CSV first.")
        name, sep, dec, encoding = f"{file.stem}.csv", ",", ".", "utf-8"
    else:
        name = file.name
        sep, dec = str(options.get("delimiter", ",")), str(options.get("decimal", "."))
        encoding = str(options.get("encoding", "utf-8"))
    r_encoding = "UTF-8-BOM" if encoding.startswith("utf-8") else "windows-1252"
    lines += [
        f"data_file <- {_s(name)}",
        "raw <- utils::read.csv(data_file,",
        f"  sep = {_s(sep)}, dec = {_s(dec)}, check.names = FALSE, strip.white = TRUE,",
        f"  fileEncoding = {_s(r_encoding)}, na.strings = {_vector(['', 'NA', *markers])})",
        "names(raw) <- trimws(names(raw))",
    ]
    for number in (_number(m) for m in markers):
        if number is None:
            continue
        lines.append(
            "for (j in names(raw)) if (is.numeric(raw[[j]])) "
            f"raw[[j]][raw[[j]] %in% {number!r}] <- NA"
        )
    return lines


R_COMPARE = {"eq": "==", "ne": "!=", "lt": "<", "le": "<=", "gt": ">", "ge": ">="}

# Mirrors sematrix.data.transform.condition_mask: numbers on a numeric column (decimal comma
# allowed), category text on a text column, and a missing cell never meets a comparison.
FILTER_HELPER = """meets <- function(x, op, v) {
  if (is.numeric(x)) {
    v <- as.numeric(sub(",", ".", v, fixed = TRUE))
  } else {
    x <- trimws(as.character(x))
  }
  r <- get(op)(x, v)
  !is.na(x) & !is.na(r) & r
}"""


def _filter(op: dict[str, Any]) -> str:
    """`raw <- raw[<conditions>, ]` for a case filter step (ADR-062)."""
    parts = []
    for cond in op.get("conditions") or []:
        column = f"raw[[{_s(cond['column'])}]]"
        operator = str(cond["operator"])
        if operator == "missing":
            parts.append(f"is.na({column})")
        elif operator == "present":
            parts.append(f"!is.na({column})")
        elif operator in R_COMPARE:
            value = _s(str(cond.get("value", "")).strip())
            parts.append(f"meets({column}, {_s(R_COMPARE[operator])}, {value})")
        else:
            raise SematrixError("R_CODE_UNAVAILABLE", f"unknown filter operator: {operator}")
    if not parts:
        raise SematrixError("R_CODE_UNAVAILABLE", "a filter step without conditions")
    joined = (" | " if op.get("combine") == "any" else " & ").join(parts)
    return f"raw <- raw[{joined}, , drop = FALSE]"


def _transforms(operations: list[dict[str, Any]]) -> list[str]:
    lines = []
    if any(op.get("op") == "filter" for op in operations):
        lines += ["# Select cases (filter): rows that meet the conditions", FILTER_HELPER]
    for op in operations:
        if op.get("op") == "reverse":
            total = float(op["min"]) + float(op["max"])
            lines += [f"raw[[{_s(c)}]] <- {total!r} - raw[[{_s(c)}]]" for c in op["columns"]]
        elif op.get("op") == "compute":
            fn = "rowSums" if op.get("fn") == "sum" else "rowMeans"
            columns = _vector([str(c) for c in op["columns"]])
            lines.append(
                f"raw[[{_s(str(op['name']).strip())}]] <- {fn}(raw[, {columns}, drop = FALSE])"
            )
        elif op.get("op") == "filter":
            lines.append(_filter(op))
        else:
            raise SematrixError("R_CODE_UNAVAILABLE", f"unknown transformation: {op.get('op')}")
    return lines


def _prepare(spec: ModelSpec, idmap: IdMap, missing: str) -> list[str]:
    names = spec.indicator_names()
    lines = [
        "",
        "# 2. Model columns under short ids, then the missing-value treatment",
        f"data <- raw[, {_vector(names)}, drop = FALSE]",
        f"names(data) <- {_vector([idmap.indicator_id(n) for n in names])}",
        "data[] <- lapply(data, as.numeric)",
    ]
    if missing == "casewise":
        lines.append("data <- data[stats::complete.cases(data), , drop = FALSE]")
    else:
        lines.append(
            "for (j in names(data)) data[[j]][is.na(data[[j]])] <- mean(data[[j]], na.rm = TRUE)"
        )
    return lines


def _model(spec: ModelSpec, idmap: IdMap) -> list[str]:
    lines = ["", "# 3. Model"]
    lines += [f"#   {idmap.construct_id(c.id)} = {_s(c.id)}" for c in spec.constructs]
    items = []
    # Lower-order constructs first, as the engine builds them.
    for c in sorted(spec.constructs, key=lambda c: c.higher_order is not None):
        cid = _s(idmap.construct_id(c.id))
        weights = "mode_B" if c.mode == "formative" else "mode_A"
        if c.higher_order:
            kids = _vector([idmap.construct_id(k) for k in c.higher_order.children])
            items.append(
                f"higher_composite({cid}, dimensions = {kids}, method = two_stage, "
                f"weights = {weights})"
            )
        else:
            columns = _vector([idmap.indicator_id(i) for i in c.indicators])
            items.append(f"composite({cid}, {columns}, weights = {weights})")
    for m in spec.moderations:
        items.append(
            f"interaction_term(iv = {_s(idmap.construct_id(m.iv))}, "
            f"moderator = {_s(idmap.construct_id(m.moderator))}, method = {m.method})"
        )
    edges = [
        f"paths(from = {_s(idmap.construct_id(p.source))}, to = {_s(idmap.construct_id(p.target))})"
        for p in spec.structural_paths()
    ]
    return [
        *lines,
        "mm <- constructs(",
        ",\n".join(f"  {item}" for item in items),
        ")",
        "sm <- relationships(",
        ",\n".join(f"  {edge}" for edge in edges),
        ")",
    ]


def _estimate(kind: str, settings: dict[str, Any], seed: int | None) -> list[str]:
    weighting = "path_factorial" if settings.get("weighting") == "factor" else "path_weighting"
    lines = [
        "",
        "# 4. Estimation",
        "pls_model <- estimate_pls(",
        "  data = data, measurement_model = mm, structural_model = sm,",
        f"  inner_weights = {weighting}, missing = mean_replacement, missing_value = NA,",
        f"  maxIt = {int(settings['max_iter'])}, "
        f"stopCriterion = {round(-math.log10(float(settings['stop'])))}",
        ")",
        "print(round(pls_model$path_coef, 3))",
    ]
    if kind == "pls.bootstrap":
        lines += [
            "",
            "# 5. Bootstrapping",
            "boot_model <- bootstrap_model(pls_model, "
            f"nboot = {int(settings['nboot'])}, cores = 1, seed = {int(settings['seed'])})",
            "print(round(apply(boot_model$boot_paths, c(1, 2), stats::sd), 3))",
        ]
    elif kind == "pls.predict":
        lines += [
            "",
            "# 5. PLSpredict",
            f"set.seed({int(settings.get('seed', seed or 1234))})",
            "pls_prediction <- predict_pls(pls_model, technique = predict_EA, "
            f"noFolds = {int(settings['folds'])}, reps = {int(settings['reps'])}, cores = 1)",
            "print(summary(pls_prediction))",
        ]
    return lines


def r_script(result: dict[str, Any]) -> str:
    """The script for `result`. Raises R_CODE_UNAVAILABLE when it cannot be exact."""
    kind = str(result.get("kind"))
    inputs = result.get("inputs") or {}
    if kind not in SUPPORTED or not inputs.get("model"):
        raise SematrixError(
            "R_CODE_UNAVAILABLE",
            "R code is available for PLS, bootstrapping and PLSpredict runs of this version",
        )
    spec = ModelSpec.from_dict(inputs["model"])
    idmap = IdMap.for_model(spec)
    settings = result.get("settings") or {}
    seminr = (result.get("r_packages") or {}).get("seminr", "?")
    lines = [
        f"# SEMatrix {result.get('app_version', '?')}: {kind}",
        f"# Computed with R {result.get('r_version', '?')}, seminr {seminr}.",
        "# Other versions can give other numbers.",
        "library(seminr)",
        "",
        *_read_data(inputs),
        *_transforms(inputs.get("transforms") or []),
        *_prepare(spec, idmap, str(settings.get("missing", "mean_replacement"))),
        *_model(spec, idmap),
        *_estimate(kind, settings, result.get("seed")),
    ]
    return "\n".join(lines) + "\n"
