"""Analysis entry points used by the RPC layer and by validation tests."""

from __future__ import annotations

import shutil
import uuid
from collections.abc import Callable
from pathlib import Path
from typing import Any

import pandas as pd

from sematrix.adapters import cb_lavaan, pls_csem, pls_seminr
from sematrix.data.columns import suggest_kind
from sematrix.data.jobdata import category_text, write_job_data
from sematrix.errors import DataError, ModelError, RWorkerError, SematrixError
from sematrix.jobs.rworker_client import RWorker
from sematrix.model.ids import IdMap
from sematrix.model.spec import ModelSpec
from sematrix.model.validate import (
    validate_cb,
    validate_cb_measurement,
    validate_cvpat,
    validate_mga,
    validate_pls,
    validate_plsc,
)
from sematrix.paths import tmp_root
from sematrix.result.hypotheses import TABLE as HYPOTHESIS_TABLE
from sematrix.result.hypotheses import hypothesis_table
from sematrix.result.mediation import TABLE as MEDIATION_TABLE
from sematrix.result.mediation import mediation_table
from sematrix.result.normalize import build_result, unmap_safe_ids
from sematrix.settings import BootstrapSettings, CbSettings, PlsSettings, PredictSettings

Progress = Callable[[dict[str, Any]], None]
RequestBuilder = Callable[[IdMap, Path], dict[str, Any]]


def _request_mapped(
    worker: RWorker,
    fn: str,
    args: dict[str, Any],
    idmap: IdMap,
    on_progress: Progress | None = None,
) -> dict[str, Any]:
    try:
        return worker.request(fn, args, on_progress=on_progress)
    except RWorkerError as exc:
        raise RWorkerError(exc.code, unmap_safe_ids(exc.message, idmap), exc.detail) from exc


def _run(
    worker: RWorker,
    kind: str,
    fn: str,
    data: pd.DataFrame,
    spec: ModelSpec,
    build_request: RequestBuilder,
    settings: dict[str, Any],
    tmp_dir: Path | None,
    seed: int | None = None,
    on_progress: Progress | None = None,
    validator: Callable[[ModelSpec], None] = validate_pls,
) -> dict[str, Any]:
    """Validate, write job data under safe ids, call R, normalize. The job folder is removed."""
    validator(spec)
    idmap = IdMap.for_model(spec)
    job_dir = (tmp_dir or tmp_root()) / uuid.uuid4().hex[:8]
    try:
        data_path = job_dir / "data.parquet"
        write_job_data(data, idmap, data_path)
        raw = _request_mapped(worker, fn, build_request(idmap, data_path), idmap, on_progress)
    finally:
        shutil.rmtree(job_dir, ignore_errors=True)
    return build_result(kind, raw, idmap, settings, worker.versions, seed=seed, spec=spec)


def run_pls(
    worker: RWorker,
    data: pd.DataFrame,
    spec: ModelSpec,
    settings: PlsSettings | None = None,
    tmp_dir: Path | None = None,
) -> dict[str, Any]:
    """PLS algorithm (`pls.run`)."""
    pls = settings or PlsSettings()
    return _run(
        worker,
        "pls.run",
        pls_seminr.FN_ESTIMATE,
        data,
        spec,
        lambda idmap, path: pls_seminr.estimate_request(spec, idmap, pls, path),
        pls.to_dict(),
        tmp_dir,
    )


def run_pls_bootstrap(
    worker: RWorker,
    data: pd.DataFrame,
    spec: ModelSpec,
    settings: PlsSettings | None = None,
    boot: BootstrapSettings | None = None,
    tmp_dir: Path | None = None,
    on_progress: Progress | None = None,
) -> dict[str, Any]:
    """Bootstrapping (`pls.bootstrap`). Same seed gives identical numbers on every machine.

    The mediation_analysis table is derived from the bootstrap tables (result/mediation.py).
    """
    pls = settings or PlsSettings()
    bs = boot or BootstrapSettings()
    result = _run(
        worker,
        "pls.bootstrap",
        pls_seminr.FN_BOOTSTRAP,
        data,
        spec,
        lambda idmap, path: pls_seminr.bootstrap_request(spec, idmap, pls, bs, path),
        {**pls.to_dict(), **bs.to_dict()},
        tmp_dir,
        seed=bs.seed,
        on_progress=on_progress,
    )
    mediation = mediation_table(result)
    if mediation is not None:
        result["tables"][MEDIATION_TABLE] = mediation
    hypotheses = hypothesis_table(result, spec)
    if hypotheses is not None:
        result["tables"][HYPOTHESIS_TABLE] = hypotheses
    return result


def run_pls_predict(
    worker: RWorker,
    data: pd.DataFrame,
    spec: ModelSpec,
    settings: PlsSettings | None = None,
    predict: PredictSettings | None = None,
    tmp_dir: Path | None = None,
) -> dict[str, Any]:
    """PLSpredict (`pls.predict`)."""
    pls = settings or PlsSettings()
    pr = predict or PredictSettings()
    return _run(
        worker,
        "pls.predict",
        pls_seminr.FN_PREDICT,
        data,
        spec,
        lambda idmap, path: pls_seminr.predict_request(spec, idmap, pls, pr, path),
        {**pls.to_dict(), **pr.to_dict()},
        tmp_dir,
        seed=pr.seed,
    )


def run_pls_plsc(
    worker: RWorker,
    data: pd.DataFrame,
    spec: ModelSpec,
    settings: PlsSettings | None = None,
    tmp_dir: Path | None = None,
) -> dict[str, Any]:
    """Consistent PLS-SEM (PLSc) via cSEM (`pls.plsc`)."""
    pls = settings or PlsSettings()
    return _run(
        worker,
        "pls.plsc",
        pls_csem.FN_PLSC,
        data,
        spec,
        lambda idmap, path: pls_csem.plsc_request(spec, idmap, pls, path),
        pls.to_dict(),
        tmp_dir,
        validator=validate_plsc,
    )


def run_pls_plsc_bootstrap(
    worker: RWorker,
    data: pd.DataFrame,
    spec: ModelSpec,
    settings: PlsSettings | None = None,
    boot: BootstrapSettings | None = None,
    tmp_dir: Path | None = None,
    on_progress: Progress | None = None,
) -> dict[str, Any]:
    """PLSc bootstrapping via cSEM (`pls.plsc_bootstrap`)."""
    pls = settings or PlsSettings()
    bs = boot or BootstrapSettings()
    result = _run(
        worker,
        "pls.plsc_bootstrap",
        pls_csem.FN_PLSC_BOOTSTRAP,
        data,
        spec,
        lambda idmap, path: pls_csem.plsc_bootstrap_request(spec, idmap, pls, bs, path),
        {**pls.to_dict(), **bs.to_dict()},
        tmp_dir,
        seed=bs.seed,
        on_progress=on_progress,
        validator=validate_plsc,
    )
    mediation = mediation_table(result)
    if mediation is not None:
        result["tables"][MEDIATION_TABLE] = mediation
    hypotheses = hypothesis_table(result, spec)
    if hypotheses is not None:
        result["tables"][HYPOTHESIS_TABLE] = hypotheses
    return result


def run_pls_mga(
    worker: RWorker,
    data: pd.DataFrame,
    spec: ModelSpec,
    settings: PlsSettings | None = None,
    boot: BootstrapSettings | None = None,
    tmp_dir: Path | None = None,
    on_progress: Progress | None = None,
) -> dict[str, Any]:
    """Multi-group analysis (MGA) and MICOM via cSEM (`pls.mga`)."""
    validate_mga(spec)
    assert spec.groups is not None
    g_var = spec.groups.variable
    if g_var not in data.columns:
        raise DataError("DATA_COLUMN_NOT_FOUND", f"grouping column not found: {g_var}")
    idmap = IdMap.for_model(spec)
    mapped = (
        data[g_var].map(category_text).map(lambda x: idmap.groups.get(x) if x is not None else None)
    )
    filtered = data.loc[mapped.notna()].copy()
    filtered[g_var] = mapped.loc[mapped.notna()]
    for lvl, gid in idmap.groups.items():
        if int((filtered[g_var] == gid).sum()) < 5:
            raise DataError(
                "DATA_GROUP_TOO_SMALL",
                f"group '{lvl}' needs at least 5 observations",
            )
    pls = settings or PlsSettings()
    bs = boot or BootstrapSettings()
    job_dir = (tmp_dir or tmp_root()) / uuid.uuid4().hex[:8]
    try:
        data_path = job_dir / "data.parquet"
        write_job_data(filtered, idmap, data_path, text_columns={g_var: "g000"})
        raw = worker.request(
            pls_csem.FN_MGA,
            pls_csem.mga_request(spec, idmap, pls, bs, data_path),
            on_progress=on_progress,
        )
    finally:
        shutil.rmtree(job_dir, ignore_errors=True)
    return build_result(
        "pls.mga",
        raw,
        idmap,
        {**pls.to_dict(), **bs.to_dict()},
        worker.versions,
        seed=bs.seed,
        spec=spec,
    )


def run_pls_redundancy(
    worker: RWorker,
    data: pd.DataFrame,
    pairs: list[dict[str, Any]],
    settings: PlsSettings | None = None,
    tmp_dir: Path | None = None,
) -> dict[str, Any]:
    """Redundancy analysis for formative constructs (`pls.redundancy`)."""
    if not pairs:
        raise SematrixError(
            "REDUNDANCY_EMPTY", "at least one construct/global-item pair is required"
        )
    all_cols: list[str] = []
    for p in pairs:
        con = p.get("construct")
        inds = p.get("indicators") or []
        g_item = p.get("global_item")
        if not con or not inds or not g_item:
            raise SematrixError(
                "REDUNDANCY_INVALID",
                "each pair needs construct, indicators, global_item",
            )
        for col in [*inds, g_item]:
            if col not in data.columns:
                raise DataError("DATA_COLUMN_MISSING", f"column not found: {col}")
            if col not in all_cols:
                all_cols.append(col)
    pls = settings or PlsSettings()
    idmap = IdMap.for_columns(all_cols)
    for n, p in enumerate(pairs, 1):
        idmap.constructs[p["construct"]] = f"c{n:03d}"
    job_dir = (tmp_dir or tmp_root()) / uuid.uuid4().hex[:8]
    try:
        data_path = job_dir / "data.parquet"
        write_job_data(data, idmap, data_path)
        raw = worker.request(
            pls_csem.FN_REDUNDANCY,
            pls_csem.redundancy_request(pairs, idmap, pls, data_path),
        )
    finally:
        shutil.rmtree(job_dir, ignore_errors=True)
    return build_result("pls.redundancy", raw, idmap, pls.to_dict(), worker.versions)


def run_pls_cvpat(
    worker: RWorker,
    data: pd.DataFrame,
    spec1: ModelSpec,
    spec2: ModelSpec,
    settings: PlsSettings | None = None,
    predict: PredictSettings | None = None,
    tmp_dir: Path | None = None,
) -> dict[str, Any]:
    """Two-model CVPAT comparison (`pls.cvpat`, ADR-033)."""
    validate_cvpat(spec1)
    validate_cvpat(spec2)
    pls = settings or PlsSettings()
    pred = predict or PredictSettings()
    idmap = IdMap.for_models(spec1, spec2)
    job_dir = (tmp_dir or tmp_root()) / uuid.uuid4().hex[:8]
    try:
        data_path = job_dir / "data.parquet"
        write_job_data(data, idmap, data_path)
        raw = worker.request(
            pls_csem.FN_CVPAT,
            pls_csem.cvpat_request(spec1, spec2, idmap, pls, pred, data_path),
        )
    finally:
        shutil.rmtree(job_dir, ignore_errors=True)
    return build_result(
        "pls.cvpat",
        raw,
        idmap,
        {**pls.to_dict(), **pred.to_dict()},
        worker.versions,
        seed=pred.seed,
        spec=spec1,
    )


def run_cb_sem(
    worker: RWorker,
    data: pd.DataFrame,
    spec: ModelSpec,
    settings: CbSettings | None = None,
    tmp_dir: Path | None = None,
) -> dict[str, Any]:
    """CB-SEM / CFA estimation via lavaan (`cb.run`)."""
    cb = settings or CbSettings()
    return _run(
        worker,
        "cb.run",
        cb_lavaan.FN_CB_RUN,
        data,
        spec,
        lambda ids, path: cb_lavaan.cb_request(spec, ids, cb, path),
        cb.to_dict(),
        tmp_dir,
        seed=cb.seed if cb.se == "bootstrap" or cb.bollen_stine else None,
        validator=validate_cb,
    )


def run_cb_invariance(
    worker: RWorker,
    data: pd.DataFrame,
    spec: ModelSpec,
    settings: CbSettings | None = None,
    tmp_dir: Path | None = None,
) -> dict[str, Any]:
    """Multi-group measurement invariance via lavaan (`cb.invariance`)."""
    validate_cb_measurement(spec)
    if spec.groups is None or not spec.groups.variable or len(spec.groups.levels) < 2:
        raise ModelError(
            "MODEL_INVALID_GROUPS",
            "invariance requires a grouping variable and >= 2 levels",
        )
    g_var = spec.groups.variable
    if g_var not in data.columns:
        raise DataError("DATA_COLUMN_NOT_FOUND", f"group variable not found: {g_var}")
    idmap = IdMap.for_model(spec)
    # Same labels as MGA: 1.0 (a numeric column with blanks) is level "1".
    mapped = (
        data[g_var].map(category_text).map(lambda x: idmap.groups.get(x) if x is not None else None)
    )
    filtered = data.loc[mapped.notna()].copy()
    filtered[g_var] = mapped.loc[mapped.notna()]
    for lvl, gid in idmap.groups.items():
        if int((filtered[g_var] == gid).sum()) < 5:
            raise DataError("DATA_GROUP_TOO_SMALL", f"group '{lvl}' has fewer than 5 observations")
    cb = settings or CbSettings()
    job_dir = (tmp_dir or tmp_root()) / uuid.uuid4().hex[:8]
    data_path = job_dir / "data.parquet"
    request = cb_lavaan.cb_invariance_request(spec, idmap, cb, data_path)
    try:
        write_job_data(filtered, idmap, data_path, text_columns={g_var: "g000"})
        raw = _request_mapped(worker, cb_lavaan.FN_CB_INVARIANCE, request, idmap)
    finally:
        shutil.rmtree(job_dir, ignore_errors=True)
    return build_result("cb.invariance", raw, idmap, cb.to_dict(), worker.versions, spec=spec)


def run_cb_compare(
    worker: RWorker,
    data: pd.DataFrame,
    spec1: ModelSpec,
    spec2: ModelSpec,
    settings: CbSettings | None = None,
    tmp_dir: Path | None = None,
) -> dict[str, Any]:
    """Compare two nested CB-SEM models via lavaan::lavTestLRT (`cb.compare`)."""
    validate_cb_measurement(spec1)
    validate_cb_measurement(spec2)
    idmap = IdMap.for_models(spec1, spec2)
    names = list(dict.fromkeys([*spec1.indicator_names(), *spec2.indicator_names()]))
    missing = [name for name in names if name not in data.columns]
    if missing:
        raise DataError("DATA_COLUMN_NOT_FOUND", f"column not found: {missing[0]}")
    cb = settings or CbSettings()
    job_dir = (tmp_dir or tmp_root()) / uuid.uuid4().hex[:8]
    try:
        data_path = job_dir / "data.parquet"
        write_job_data(data, idmap, data_path)
        raw = _request_mapped(
            worker,
            cb_lavaan.FN_CB_COMPARE,
            cb_lavaan.cb_compare_request(spec1, spec2, idmap, cb, data_path),
            idmap,
        )
    finally:
        shutil.rmtree(job_dir, ignore_errors=True)
    return build_result("cb.compare", raw, idmap, cb.to_dict(), worker.versions, spec=spec1)


FN_DESCRIBE = "data_describe"


def numeric_columns(data: pd.DataFrame) -> list[str]:
    """Columns that can be described: numeric dtype (text columns are skipped)."""
    return [str(c) for c in data.columns if pd.api.types.is_numeric_dtype(data[c])]


def text_columns(data: pd.DataFrame) -> list[str]:
    """Columns that are not numeric."""
    return [str(c) for c in data.columns if not pd.api.types.is_numeric_dtype(data[c])]


def default_demographics(data: pd.DataFrame) -> list[str]:
    """Non-numeric columns that look categorical (excluding IDs and free text)."""
    return [
        str(c)
        for c in data.columns
        if not pd.api.types.is_numeric_dtype(data[c])
        and suggest_kind(str(c), data[c]) != "id"
    ]


def run_describe(
    worker: RWorker,
    data: pd.DataFrame,
    columns: list[str] | None = None,
    tmp_dir: Path | None = None,
    demographics: list[str] | None = None,
    value_labels: dict[str, dict[str, str]] | None = None,
) -> dict[str, Any]:
    """Descriptives, normality and missing values (`data.describe`) on the raw data.

    No missing-value treatment is applied: each indicator is described on its available cases.
    `demographics` (default: categorical text columns, excluding IDs/free text) get a frequency
    table ("Gambaran responden").
    """
    names = columns if columns is not None else numeric_columns(data)
    groups = demographics if demographics is not None else default_demographics(data)
    names = [n for n in names if n not in groups]
    if not names:
        raise DataError("DATA_NO_COLUMNS", "no numeric columns to describe")
    idmap = IdMap.for_columns(names)
    group_ids = {name: f"g{n:03d}" for n, name in enumerate(groups, 1)}
    idmap.indicators.update(group_ids)
    job_dir = (tmp_dir or tmp_root()) / uuid.uuid4().hex[:8]
    try:
        data_path = job_dir / "data.parquet"
        numeric_map = IdMap(indicators={n: idmap.indicators[n] for n in names})
        write_job_data(data, numeric_map, data_path, text_columns=group_ids)
        raw = worker.request(
            FN_DESCRIBE,
            {"data_path": data_path.as_posix(), "demographics": list(group_ids.values())},
        )
    finally:
        shutil.rmtree(job_dir, ignore_errors=True)
    settings = {"columns": len(names), "demographics": len(groups)}
    result = build_result("data.describe", raw, idmap, settings, worker.versions)
    apply_value_labels(result, value_labels or {})
    return result


def apply_value_labels(result: dict[str, Any], labels: dict[str, dict[str, str]]) -> None:
    """SPSS value labels name the categories of the respondent profile (docs/06)."""
    table = result["tables"].get("frequencies")
    if not table or not labels:
        return
    for row in table["data"]:
        mapping = labels.get(str(row[0]))
        if not mapping or row[1] is None:
            continue
        # Keys come from pyreadstat as "1.0"; the category reads "1".
        category = str(row[1])
        row[1] = mapping.get(category, mapping.get(f"{category}.0", category))
