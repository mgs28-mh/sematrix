"""JSON-RPC 2.0 server over NDJSON (docs/09-rpc-api.md)."""

from __future__ import annotations

import dataclasses
import json
import logging
import math
import threading
from collections.abc import Callable
from pathlib import Path
from typing import Any

from sematrix import __version__
from sematrix.analysis import (
    run_cb_compare,
    run_cb_invariance,
    run_cb_sem,
    run_describe,
    run_pls,
    run_pls_bootstrap,
    run_pls_cvpat,
    run_pls_mga,
    run_pls_plsc,
    run_pls_plsc_bootstrap,
    run_pls_predict,
    run_pls_redundancy,
)
from sematrix.autosave import discard_autosave, list_autosaves, write_autosave
from sematrix.data.importers import Dataset, import_data
from sematrix.data.jobdata import category_text
from sematrix.data.transform import transform_dataset
from sematrix.diagnostics import export_diagnostics
from sematrix.errors import ModelError, SematrixError
from sematrix.export.docx_export import export_docx
from sematrix.export.r_code import r_script
from sematrix.export.xlsx_export import export_xlsx
from sematrix.interpret.engine import evaluate_result
from sematrix.interpret.recommend import Z_TWO_TAILED, generate_recommendations, min_sample_size
from sematrix.jobs.queue import JobFn, JobManager
from sematrix.jobs.rworker_client import RWorker
from sematrix.model.simplis import looks_like_simplis, parse_simplis, to_simplis
from sematrix.model.spec import ModelSpec
from sematrix.model.syntax import parse_lavaan_via_r, to_lavaan_syntax
from sematrix.model.validate import validate_cb, validate_pls
from sematrix.narrative.generator import generate_narrative
from sematrix.paths import rscript_path, rworker_dir
from sematrix.profile import (
    export_team_profile,
    import_team_profile,
    load_team_profile,
    save_team_profile,
    standard_thresholds,
    thresholds_key,
)
from sematrix.project import open_project, release_lock, save_project
from sematrix.result.compare import compare_results
from sematrix.result.provenance import job_inputs, stamp
from sematrix.settings import BootstrapSettings, CbSettings, PlsSettings, PredictSettings
from sematrix.update_check import check_shared_update, prepare_update

log = logging.getLogger("sematrix.rpc")
MAX_GROUP_LEVELS = 30  # more distinct values are an id or a measure, not groups
_NO_REPLY = object()  # a JSON-RPC notification gets no reply
# These wait for R or for a file share, so they answer from a thread: cancel must get through.
_SLOW_METHODS = frozenset(
    {"sample.cb_power", "model.from_lavaan", "app.check_update", "app.prepare_update"}
)

PROTOCOL_VERSION = 1
CAPABILITIES = [
    "data.import:csv",
    "data.import:xlsx",
    "data.import:sav",
    "data.preview",
    "data.describe",
    "data.transform",
    "model.validate:pls",
    "pls.run",
    "pls.bootstrap",
    "pls.predict",
    "pls.plsc",
    "pls.plsc_bootstrap",
    "pls.mga",
    "interpret.evaluate",
    "narrative.generate",
    "export.docx",
    "export.xlsx",
    "project.save",
    "project.open",
    "project.autosave",
    "diagnostics.export",
]

PARSE_ERROR = -32700
INVALID_REQUEST = -32600
METHOD_NOT_FOUND = -32601
INVALID_PARAMS = -32602
APP_ERROR = -32000


class RpcError(Exception):
    def __init__(self, code: int, message: str, data: dict[str, Any] | None = None) -> None:
        super().__init__(message)
        self.code = code
        self.message = message
        self.data = data


def _clean(value: Any) -> Any:
    """JSON has no NaN/Infinity: they become null, like `NA` from R."""
    if isinstance(value, float) and not math.isfinite(value):
        return None
    if isinstance(value, dict):
        return {k: _clean(v) for k, v in value.items()}
    if isinstance(value, list | tuple):
        return [_clean(v) for v in value]
    return value


def _settings[T](cls: type[T], raw: dict[str, Any]) -> T:
    """Build a settings dataclass from the fields of `raw` that belong to it."""
    names = {f.name for f in dataclasses.fields(cls)}  # type: ignore[arg-type]
    try:
        return cls(**{k: v for k, v in raw.items() if k in names})
    except TypeError as exc:
        raise SematrixError("SETTING_INVALID", str(exc)) from exc


class Server:
    """Dispatches requests. Heavy methods return a job id and report through notifications."""

    def __init__(
        self,
        send: Callable[[dict[str, Any]], None],
        worker_factory: Callable[[], RWorker] | None = None,
        tmp_dir: Path | None = None,
    ) -> None:
        self._send = send
        self._tmp_dir = tmp_dir
        self._lock = threading.Lock()
        self._datasets: dict[str, Dataset] = {}
        self._results: dict[str, dict[str, Any]] = {}
        # Project whose .semproj.lock this engine wrote; released on close (docs/10).
        self._open_project: Path | None = None
        # Autosave snapshots written by this engine; not offered to itself for recovery (ADR-040).
        self._autosave_keys: set[str] = set()
        self.running = True
        factory = worker_factory or (lambda: RWorker(rscript_path(), rworker_dir()))
        self._jobs = JobManager(factory, self._notify, self._store_result)
        self._methods: dict[str, Callable[[dict[str, Any]], Any]] = {
            "engine.hello": self._hello,
            "engine.shutdown": self._shutdown,
            "data.import": self._data_import,
            "data.preview": self._data_preview,
            "data.levels": self._data_levels,
            "result.compare": self._result_compare,
            "sample.min_n": self._sample_min_n,
            "sample.cb_power": self._sample_cb_power,
            "data.describe": self._data_describe,
            "data.transform": self._data_transform,
            "model.validate": self._model_validate,
            "pls.run": self._pls_run,
            "pls.bootstrap": self._pls_bootstrap,
            "pls.predict": self._pls_predict,
            "pls.plsc": self._pls_plsc,
            "pls.plsc_bootstrap": self._pls_plsc_bootstrap,
            "pls.mga": self._pls_mga,
            "pls.redundancy": self._pls_redundancy,
            "pls.cvpat": self._pls_cvpat,
            "cb.run": self._cb_run,
            "cb.invariance": self._cb_invariance,
            "cb.compare": self._cb_compare,
            "model.to_lavaan": self._model_to_lavaan,
            "model.from_lavaan": self._model_from_lavaan,
            "job.cancel": self._job_cancel,
            "result.get": self._result_get,
            "result.release": self._result_release,
            "result.r_code": self._result_r_code,
            "session.restore": self._session_restore,
            "interpret.evaluate": self._interpret_evaluate,
            "interpret.recommend": self._interpret_recommend,
            "narrative.generate": self._narrative_generate,
            "export.docx": self._export_docx,
            "export.xlsx": self._export_xlsx,
            "project.save": self._project_save,
            "project.open": self._project_open,
            "project.autosave": self._project_autosave,
            "project.recovery_list": self._project_recovery_list,
            "project.recovery_discard": self._project_recovery_discard,
            "diagnostics.export": self._diagnostics_export,
            "app.check_update": self._app_check_update,
            "app.prepare_update": self._app_prepare_update,
            "profile.get": self._profile_get,
            "profile.save": self._profile_save,
            "profile.import": self._profile_import,
            "profile.export": self._profile_export,
        }

    # ---- transport -------------------------------------------------------------------------

    def handle_line(self, line: str) -> None:
        """Handle one request line. Never raises: every failure becomes a JSON-RPC error."""
        request_id: Any = None
        try:
            try:
                request = json.loads(line)
            except json.JSONDecodeError as exc:
                raise RpcError(PARSE_ERROR, "Parse error") from exc
            if not isinstance(request, dict) or request.get("jsonrpc") != "2.0":
                raise RpcError(INVALID_REQUEST, "Invalid Request")
            request_id = request.get("id")
            method = request.get("method")
            params = request.get("params", {})
            if not isinstance(method, str) or not isinstance(params, dict):
                raise RpcError(INVALID_REQUEST, "Invalid Request")
            handler = self._methods.get(method)
            if handler is None:
                raise RpcError(METHOD_NOT_FOUND, f"Method not found: {method}")
            reply_id = request_id if "id" in request else _NO_REPLY
            what_if = method == "interpret.recommend" and "dataset_id" in params
            if what_if or method in _SLOW_METHODS:
                # What-if refits the model several times; other requests must not wait for it.
                threading.Thread(
                    target=self._answer, args=(handler, params, reply_id), daemon=True
                ).start()
                return
            self._answer(handler, params, reply_id)
        except RpcError as exc:
            self._error(request_id, exc.code, exc.message, exc.data)

    def _answer(
        self, handler: Callable[[dict[str, Any]], Any], params: dict[str, Any], request_id: Any
    ) -> None:
        try:
            result = handler(params)
            if request_id is not _NO_REPLY:
                self._send({"jsonrpc": "2.0", "id": request_id, "result": _clean(result)})
        except RpcError as exc:
            self._error(request_id, exc.code, exc.message, exc.data)
        except SematrixError as exc:
            self._error(
                request_id,
                APP_ERROR,
                exc.message,
                {"code": exc.code, "detail": exc.detail},
            )
        except Exception as exc:  # noqa: BLE001 - the server must survive any handler bug
            log.exception("rpc.handler_crashed")
            self._error(request_id, APP_ERROR, str(exc), {"code": "INTERNAL_ERROR"})

    def close(self) -> None:
        self.running = False
        self._jobs.shutdown()
        if self._open_project is not None:
            release_lock(self._open_project)
            self._open_project = None

    def _error(self, request_id: Any, code: int, message: str, data: dict[str, Any] | None) -> None:
        error: dict[str, Any] = {"code": code, "message": message}
        if data is not None:
            error["data"] = data
        self._send({"jsonrpc": "2.0", "id": request_id, "error": error})

    def _notify(self, method: str, params: dict[str, Any]) -> None:
        self._send({"jsonrpc": "2.0", "method": method, "params": _clean(params)})

    def _store_result(self, result: dict[str, Any]) -> str:
        with self._lock:
            self._results[result["result_id"]] = result
        return str(result["result_id"])

    # ---- helpers ---------------------------------------------------------------------------

    @staticmethod
    def _param(params: dict[str, Any], name: str, kind: type | tuple[type, ...]) -> Any:
        if name not in params or not isinstance(params[name], kind):
            raise RpcError(INVALID_PARAMS, f"Invalid params: {name}")
        return params[name]

    def _dataset(self, params: dict[str, Any]) -> Dataset:
        dataset_id = self._param(params, "dataset_id", str)
        with self._lock:
            dataset = self._datasets.get(dataset_id)
        if dataset is None:
            raise SematrixError("DATA_NOT_FOUND", f"unknown dataset: {dataset_id}")
        return dataset

    def _submit(
        self, kind: str, params: dict[str, Any], make: Callable[..., JobFn]
    ) -> dict[str, str]:
        dataset = self._dataset(params)
        spec = ModelSpec.from_dict(self._param(params, "model", dict))
        validate_pls(spec)
        settings = params.get("settings", {})
        if not isinstance(settings, dict):
            raise RpcError(INVALID_PARAMS, "Invalid params: settings")
        inputs = job_inputs(dataset, params["model"])
        return self._queue(kind, inputs, make(dataset, spec, settings))

    def _queue(self, kind: str, inputs: dict[str, Any], fn: JobFn) -> dict[str, str]:
        """Submit a job whose Result records what it was computed from."""
        return {
            "job_id": self._jobs.submit(
                kind, lambda worker, progress: stamp(fn(worker, progress), inputs)
            )
        }

    # ---- methods ---------------------------------------------------------------------------

    def _hello(self, params: dict[str, Any]) -> dict[str, Any]:
        versions = self._jobs.ensure_worker().versions
        return {
            "app_version": __version__,
            "protocol_version": PROTOCOL_VERSION,
            "r_version": versions.get("r"),
            "r_packages": versions.get("packages", {}),
            "capabilities": CAPABILITIES,
        }

    def _shutdown(self, params: dict[str, Any]) -> dict[str, bool]:
        self.running = False
        return {"ok": True}

    def _data_import(self, params: dict[str, Any]) -> dict[str, Any]:
        path = Path(self._param(params, "path", str))
        dataset = import_data(
            path,
            missing_markers=params.get("missing_markers"),
            delimiter=params.get("delimiter"),
            decimal=params.get("decimal"),
            sheet=params.get("sheet"),
            header_row=int(params.get("header_row", 0)),
        )
        with self._lock:
            self._datasets[dataset.id] = dataset
        return {"dataset_id": dataset.id, **dataset.meta}

    def _data_preview(self, params: dict[str, Any]) -> dict[str, Any]:
        dataset = self._dataset(params)
        offset = max(0, int(params.get("offset", 0)))
        limit = max(1, min(200, int(params.get("limit", 50))))
        slice_df = dataset.frame.iloc[offset : offset + limit]
        rows = [
            [None if v is None else v for v in row]
            for row in slice_df.where(slice_df.notna(), None).values.tolist()
        ]
        return {
            "total_rows": int(len(dataset.frame)),
            "offset": offset,
            "limit": limit,
            "columns": dataset.meta["columns"],
            "rows": rows,
        }

    def _data_levels(self, params: dict[str, Any]) -> dict[str, Any]:
        """Values of a grouping column with their counts, as MGA and invariance will match them."""
        dataset = self._dataset(params)
        column = self._param(params, "column", str)
        if column not in dataset.frame.columns:
            raise SematrixError("DATA_COLUMN_NOT_FOUND", f"column not found in data set: {column}")
        values = dataset.frame[column].map(category_text)
        present = values.dropna()
        missing = int(len(values) - len(present))
        counts = present.value_counts()
        if len(counts) > MAX_GROUP_LEVELS:
            return {"levels": [], "missing": missing, "too_many": True}
        levels = [{"value": str(v), "n": int(counts[v])} for v in sorted(counts.index, key=str)]
        return {"levels": levels, "missing": missing, "too_many": False}

    def _result_compare(self, params: dict[str, Any]) -> dict[str, Any]:
        found = []
        for name in ("first_id", "second_id"):
            result_id = self._param(params, name, str)
            with self._lock:
                result = self._results.get(result_id)
            if result is None:
                raise SematrixError("RESULT_NOT_FOUND", f"unknown result: {result_id}")
            found.append(result)
        return {"rows": compare_results(found[0], found[1])}

    def _sample_min_n(self, params: dict[str, Any]) -> dict[str, int]:
        path = float(self._param(params, "min_path", (int, float)))
        if not 0 < abs(path) < 1:
            raise SematrixError("SETTING_INVALID", "the smallest path must be between 0 and 1")
        return {
            "one_tailed": min_sample_size(path),
            "two_tailed": min_sample_size(path, Z_TWO_TAILED),
        }

    def _sample_cb_power(self, params: dict[str, Any]) -> dict[str, Any]:
        df = int(self._param(params, "df", (int, float)))
        n_raw = params.get("n")
        args: dict[str, Any] = {
            "df": df,
            "n": int(n_raw) if isinstance(n_raw, int | float) else None,
            "rmsea0": float(params.get("rmsea0", 0.05)),
            "rmsea1": float(params.get("rmsea1", 0.08)),
            "alpha": float(params.get("alpha", 0.05)),
            "target_power": float(params.get("target_power", 0.80)),
        }
        res = self._jobs.call(lambda worker: worker.request("cb_power", args))
        return dict(res.get("meta") or {})

    def _data_describe(self, params: dict[str, Any]) -> dict[str, str]:
        dataset = self._dataset(params)
        columns = self._names(params, "columns")
        demographics = self._names(params, "demographics")
        return self._queue(
            "data.describe",
            job_inputs(dataset, columns=columns, demographics=demographics),
            lambda worker, _progress: run_describe(
                worker,
                dataset.frame,
                columns,
                tmp_dir=self._tmp_dir,
                demographics=demographics,
                value_labels=(dataset.meta.get("options") or {}).get("value_labels"),
            ),
        )

    @staticmethod
    def _names(params: dict[str, Any], name: str) -> list[str] | None:
        value = params.get(name)
        if value is not None and not (
            isinstance(value, list) and all(isinstance(c, str) for c in value)
        ):
            raise RpcError(INVALID_PARAMS, f"Invalid params: {name}")
        return value

    def _data_transform(self, params: dict[str, Any]) -> dict[str, Any]:
        """New dataset = the source (root) dataset with all `operations` applied (docs/06)."""
        source = self._dataset({"dataset_id": self._param(params, "source_dataset_id", str)})
        operations = self._param(params, "operations", list)
        if not all(isinstance(op, dict) for op in operations):
            raise RpcError(INVALID_PARAMS, "Invalid params: operations")
        try:
            dataset = transform_dataset(source, operations)
        except KeyError as exc:
            raise SematrixError("DATA_TRANSFORM_INVALID", f"operation is missing {exc}") from exc
        with self._lock:
            self._datasets[dataset.id] = dataset
        return {"dataset_id": dataset.id, **dataset.meta}

    def _model_validate(self, params: dict[str, Any]) -> dict[str, Any]:
        """`valid`/`errors`: the PLS rules. `cb_valid`/`cb_errors`: the CB-SEM rules, so a CFA
        without paths or a model with error covariances is not flagged as broken (K8)."""
        spec = ModelSpec.from_dict(self._param(params, "model", dict))

        def check(rules: Callable[[ModelSpec], object]) -> list[dict[str, str]]:
            try:
                rules(spec)
            except ModelError as exc:
                return [{"code": exc.code, "message": exc.message}]
            return []

        pls, cb = check(validate_pls), check(validate_cb)
        return {"valid": not pls, "errors": pls, "cb_valid": not cb, "cb_errors": cb}

    def _pls_run(self, params: dict[str, Any]) -> dict[str, str]:
        def make(dataset: Dataset, spec: ModelSpec, settings: dict[str, Any]) -> JobFn:
            pls = _settings(PlsSettings, settings)
            return lambda worker, _progress: run_pls(
                worker, dataset.frame, spec, pls, tmp_dir=self._tmp_dir
            )

        return self._submit("pls.run", params, make)

    def _pls_bootstrap(self, params: dict[str, Any]) -> dict[str, str]:
        def make(dataset: Dataset, spec: ModelSpec, settings: dict[str, Any]) -> JobFn:
            pls = _settings(PlsSettings, settings)
            boot = _settings(BootstrapSettings, settings)
            return lambda worker, progress: run_pls_bootstrap(
                worker, dataset.frame, spec, pls, boot, tmp_dir=self._tmp_dir, on_progress=progress
            )

        return self._submit("pls.bootstrap", params, make)

    def _pls_predict(self, params: dict[str, Any]) -> dict[str, str]:
        def make(dataset: Dataset, spec: ModelSpec, settings: dict[str, Any]) -> JobFn:
            pls = _settings(PlsSettings, settings)
            predict = _settings(PredictSettings, settings)
            return lambda worker, _progress: run_pls_predict(
                worker, dataset.frame, spec, pls, predict, tmp_dir=self._tmp_dir
            )

        return self._submit("pls.predict", params, make)

    def _pls_plsc(self, params: dict[str, Any]) -> dict[str, str]:
        def make(dataset: Dataset, spec: ModelSpec, settings: dict[str, Any]) -> JobFn:
            pls = _settings(PlsSettings, settings)
            return lambda worker, _progress: run_pls_plsc(
                worker, dataset.frame, spec, pls, tmp_dir=self._tmp_dir
            )

        return self._submit("pls.plsc", params, make)

    def _pls_plsc_bootstrap(self, params: dict[str, Any]) -> dict[str, str]:
        def make(dataset: Dataset, spec: ModelSpec, settings: dict[str, Any]) -> JobFn:
            pls = _settings(PlsSettings, settings)
            boot = _settings(BootstrapSettings, settings)
            return lambda worker, progress: run_pls_plsc_bootstrap(
                worker, dataset.frame, spec, pls, boot, tmp_dir=self._tmp_dir, on_progress=progress
            )

        return self._submit("pls.plsc_bootstrap", params, make)

    def _pls_mga(self, params: dict[str, Any]) -> dict[str, str]:
        def make(dataset: Dataset, spec: ModelSpec, settings: dict[str, Any]) -> JobFn:
            pls = _settings(PlsSettings, settings)
            boot = _settings(BootstrapSettings, settings)
            return lambda worker, progress: run_pls_mga(
                worker, dataset.frame, spec, pls, boot, tmp_dir=self._tmp_dir, on_progress=progress
            )

        return self._submit("pls.mga", params, make)

    def _pls_redundancy(self, params: dict[str, Any]) -> dict[str, str]:
        dataset = self._dataset(params)
        pairs = self._param(params, "pairs", list)
        if not all(isinstance(p, dict) for p in pairs):
            raise RpcError(INVALID_PARAMS, "Invalid params: pairs")
        settings = params.get("settings", {})
        if not isinstance(settings, dict):
            raise RpcError(INVALID_PARAMS, "Invalid params: settings")
        pls = _settings(PlsSettings, settings)
        return self._queue(
            "pls.redundancy",
            job_inputs(dataset, pairs=pairs),
            lambda worker, _progress: run_pls_redundancy(
                worker, dataset.frame, pairs, pls, tmp_dir=self._tmp_dir
            ),
        )

    def _pls_cvpat(self, params: dict[str, Any]) -> dict[str, str]:
        dataset = self._dataset(params)
        spec1 = ModelSpec.from_dict(self._param(params, "model", dict))
        spec2 = ModelSpec.from_dict(self._param(params, "model2", dict))
        settings = params.get("settings", {})
        if not isinstance(settings, dict):
            raise RpcError(INVALID_PARAMS, "Invalid params: settings")
        pls = _settings(PlsSettings, settings)
        predict = _settings(PredictSettings, settings)
        return self._queue(
            "pls.cvpat",
            job_inputs(dataset, params["model"], model2=params["model2"]),
            lambda worker, _progress: run_pls_cvpat(
                worker, dataset.frame, spec1, spec2, pls, predict, tmp_dir=self._tmp_dir
            ),
        )

    def _cb_run(self, params: dict[str, Any]) -> dict[str, str]:
        dataset = self._dataset(params)
        spec = ModelSpec.from_dict(self._param(params, "model", dict))
        settings = params.get("settings", {})
        if not isinstance(settings, dict):
            raise RpcError(INVALID_PARAMS, "Invalid params: settings")
        cb = _settings(CbSettings, settings)
        return self._queue(
            "cb.run",
            job_inputs(dataset, params["model"]),
            lambda worker, _progress: run_cb_sem(
                worker, dataset.frame, spec, cb, tmp_dir=self._tmp_dir
            ),
        )

    def _cb_invariance(self, params: dict[str, Any]) -> dict[str, str]:
        dataset = self._dataset(params)
        spec = ModelSpec.from_dict(self._param(params, "model", dict))
        settings = params.get("settings", {})
        if not isinstance(settings, dict):
            raise RpcError(INVALID_PARAMS, "Invalid params: settings")
        cb = _settings(CbSettings, settings)
        return self._queue(
            "cb.invariance",
            job_inputs(dataset, params["model"]),
            lambda worker, _progress: run_cb_invariance(
                worker, dataset.frame, spec, cb, tmp_dir=self._tmp_dir
            ),
        )

    def _cb_compare(self, params: dict[str, Any]) -> dict[str, str]:
        dataset = self._dataset(params)
        spec1 = ModelSpec.from_dict(self._param(params, "model", dict))
        spec2 = ModelSpec.from_dict(self._param(params, "model2", dict))
        settings = params.get("settings", {})
        if not isinstance(settings, dict):
            raise RpcError(INVALID_PARAMS, "Invalid params: settings")
        cb = _settings(CbSettings, settings)
        return self._queue(
            "cb.compare",
            job_inputs(dataset, params["model"], model2=params["model2"]),
            lambda worker, _progress: run_cb_compare(
                worker, dataset.frame, spec1, spec2, cb, tmp_dir=self._tmp_dir
            ),
        )

    def _model_to_lavaan(self, params: dict[str, Any]) -> dict[str, str]:
        spec = ModelSpec.from_dict(self._param(params, "model", dict))
        dialect = params.get("dialect", "lavaan")
        if dialect not in ("lavaan", "simplis"):
            raise RpcError(INVALID_PARAMS, f"unknown syntax dialect: {dialect}")
        return {"syntax": to_simplis(spec) if dialect == "simplis" else to_lavaan_syntax(spec)}

    def _model_from_lavaan(self, params: dict[str, Any]) -> dict[str, Any]:
        """lavaan or, when the text has no `~`, LISREL SIMPLIS syntax (ADR-058)."""
        syntax = self._param(params, "syntax", str)
        columns = params.get("columns") or []
        if not isinstance(columns, list) or not all(isinstance(c, str) for c in columns):
            raise RpcError(INVALID_PARAMS, "columns must be a list of names")
        if looks_like_simplis(syntax):
            spec = parse_simplis(syntax, columns)
        else:
            spec = self._jobs.call(lambda worker: parse_lavaan_via_r(worker, syntax))
        return {
            "version": spec.version,
            "paradigm": spec.paradigm,
            "constructs": [
                {
                    "id": c.id,
                    "indicators": list(c.indicators),
                    "mode": c.mode,
                    **(
                        {
                            "higher_order": {
                                "children": list(c.higher_order.children),
                                "method": c.higher_order.method,
                            }
                        }
                        if c.higher_order is not None
                        else {}
                    ),
                }
                for c in spec.constructs
            ],
            "paths": [{"from": p.source, "to": p.target} for p in spec.paths],
            "covariances": [{"a": cov.a, "b": cov.b} for cov in spec.covariances],
        }

    def _job_cancel(self, params: dict[str, Any]) -> dict[str, bool]:
        return {"cancelled": self._jobs.cancel(self._param(params, "job_id", str))}

    def _result_get(self, params: dict[str, Any]) -> dict[str, Any]:
        result_id = self._param(params, "result_id", str)
        with self._lock:
            result = self._results.get(result_id)
        if result is None:
            raise SematrixError("RESULT_NOT_FOUND", f"unknown result: {result_id}")
        wanted = params.get("tables")
        if wanted is None:
            return result
        if not isinstance(wanted, list):
            raise RpcError(INVALID_PARAMS, "Invalid params: tables")
        missing = [name for name in wanted if name not in result["tables"]]
        if missing:
            raise SematrixError("RESULT_TABLE_NOT_FOUND", f"no such table: {', '.join(missing)}")
        return {**result, "tables": {name: result["tables"][name] for name in wanted}}

    def _result_release(self, params: dict[str, Any]) -> dict[str, bool]:
        result_id = self._param(params, "result_id", str)
        with self._lock:
            return {"released": self._results.pop(result_id, None) is not None}

    def _result_r_code(self, params: dict[str, Any]) -> dict[str, str]:
        result_id = self._param(params, "result_id", str)
        with self._lock:
            result = self._results.get(result_id)
        if result is None:
            raise SematrixError("RESULT_NOT_FOUND", f"unknown result: {result_id}")
        return {"code": r_script(result)}

    def _session_restore(self, params: dict[str, Any]) -> dict[str, list[str]]:
        """After an engine restart: data from the last snapshot, results from the app."""
        results = self._param(params, "results", list)
        if not all(isinstance(r, dict) and "result_id" in r for r in results):
            raise RpcError(INVALID_PARAMS, "Invalid params: results")
        found: list[Dataset] = []
        raw_path = params.get("path")
        if isinstance(raw_path, str) and raw_path:
            loaded = open_project(Path(raw_path), lock=False)
            by_id = {d.id: d for d in (loaded["dataset"], loaded["source_dataset"]) if d}
            found = list(by_id.values())
        with self._lock:
            self._datasets.update((d.id, d) for d in found)
            self._results.update((str(r["result_id"]), r) for r in results)
        return {"dataset_ids": [d.id for d in found]}

    def _interpret_evaluate(self, params: dict[str, Any]) -> dict[str, Any]:
        result_id = self._param(params, "result_id", str)
        profile = str(params.get("profile", "hair2022"))
        with self._lock:
            result = self._results.get(result_id)
        if result is None:
            raise SematrixError("RESULT_NOT_FOUND", f"unknown result: {result_id}")
        return evaluate_result(result, profile_name=profile, team=load_team_profile()[0])

    def _interpret_recommend(self, params: dict[str, Any]) -> dict[str, Any]:
        result_id = self._param(params, "result_id", str)
        with self._lock:
            result = self._results.get(result_id)
        if result is None:
            raise SematrixError("RESULT_NOT_FOUND", f"unknown result: {result_id}")
        limits = {**standard_thresholds(), **load_team_profile()[0]["thresholds"]}
        htmt_threshold = float(params.get("htmt_threshold", limits["htmt_strict"]))
        loading_threshold = limits["loading_min"]
        dataset_id = params.get("dataset_id")
        raw_model = params.get("model")
        if isinstance(dataset_id, str) and isinstance(raw_model, dict):
            dataset = self._dataset({"dataset_id": dataset_id})
            spec = ModelSpec.from_dict(raw_model)
            return self._jobs.call(
                lambda worker: generate_recommendations(
                    result,
                    worker=worker,
                    data=dataset.frame,
                    spec=spec,
                    tmp_dir=self._tmp_dir,
                    loading_threshold=loading_threshold,
                    htmt_threshold=htmt_threshold,
                )
            )
        return generate_recommendations(
            result, loading_threshold=loading_threshold, htmt_threshold=htmt_threshold
        )

    def _narrative_generate(self, params: dict[str, Any]) -> dict[str, Any]:
        result_ids = self._param(params, "result_ids", list)
        language = str(params.get("language", "id"))
        # Thesis defaults: APA p-values; decimal mark from the language (comma in Indonesian).
        apa_strict = bool(params.get("apa_strict", True))
        sep = params.get("decimal_sep")
        decimal_sep = str(sep) if isinstance(sep, str) and sep else None
        with self._lock:
            results = [self._results[rid] for rid in result_ids if rid in self._results]
        if not results:
            raise SematrixError("RESULT_NOT_FOUND", "no matching results")
        return generate_narrative(
            results,
            language=language,
            apa_strict=apa_strict,
            decimal_sep=decimal_sep,
            team=load_team_profile()[0],
        )

    def _export_docx(self, params: dict[str, Any]) -> dict[str, str]:
        path = Path(self._param(params, "path", str))
        title = str(params.get("title", "Laporan Analisis SEMatrix"))
        narrative_text = str(params.get("narrative_text", ""))
        result_ids = params.get("result_ids", [])
        language_docx = "en" if params.get("language") == "en" else "id"
        with self._lock:
            results = [self._results[rid] for rid in result_ids if rid in self._results]
        out = export_docx(
            path,
            title=title,
            narrative_text=narrative_text,
            results=results,
            language=language_docx,
            decimal_sep=str(params.get("decimal_sep") or ("." if language_docx == "en" else ",")),
            apa_strict=bool(params.get("apa_strict", True)),
        )
        return {"path": str(out)}

    def _export_xlsx(self, params: dict[str, Any]) -> dict[str, str]:
        path = Path(self._param(params, "path", str))
        result_ids = params.get("result_ids", [])
        with self._lock:
            results = [self._results[rid] for rid in result_ids if rid in self._results]
        out = export_xlsx(path, results=results)
        return {"path": str(out)}

    def _project_state(self, params: dict[str, Any]) -> dict[str, Any]:
        """Project content named by a save/autosave request (datasets and results held here)."""
        dataset_id = params.get("dataset_id")
        source_dataset_id = params.get("source_dataset_id")
        result_ids = params.get("result_ids", [])
        with self._lock:
            dataset = self._datasets.get(dataset_id) if isinstance(dataset_id, str) else None
            source_dataset = (
                self._datasets.get(source_dataset_id)
                if isinstance(source_dataset_id, str)
                else None
            )
            results = [self._results[rid] for rid in result_ids if rid in self._results]
        return {
            "dataset": dataset,
            "model": params.get("model", {"constructs": [], "paths": [], "layout": {}}),
            "results": results,
            "narrative": params.get("narrative"),
            "source_dataset": source_dataset,
            "transforms": params.get("transforms"),
        }

    def _project_save(self, params: dict[str, Any]) -> dict[str, Any]:
        path = Path(self._param(params, "path", str))
        saved = save_project(
            path,
            project_uuid=params.get("project_uuid"),
            expected_revision=params.get("expected_revision"),
            overwrite=bool(params.get("overwrite", False)),
            **self._project_state(params),
        )
        # The project on disk is now current: its crash snapshot is no longer needed.
        key = params.get("autosave_key")
        if isinstance(key, str) and key:
            discard_autosave(key)
            self._autosave_keys.discard(key)
        return saved

    def _project_autosave(self, params: dict[str, Any]) -> dict[str, Any]:
        key = self._param(params, "autosave_key", str)
        project_path = params.get("project_path")
        base_revision = params.get("base_revision")
        info = write_autosave(
            key,
            project_path=project_path if isinstance(project_path, str) else None,
            base_revision=base_revision if isinstance(base_revision, str) else None,
            project_uuid=params.get("project_uuid"),
            **self._project_state(params),
        )
        self._autosave_keys.add(key)
        return info

    def _project_recovery_list(self, params: dict[str, Any]) -> dict[str, Any]:
        """Snapshots left by an engine that did not shut down cleanly (not this session's own)."""
        return {"items": list_autosaves(exclude=self._autosave_keys)}

    def _project_recovery_discard(self, params: dict[str, Any]) -> dict[str, bool]:
        key = self._param(params, "autosave_key", str)
        self._autosave_keys.discard(key)
        return {"ok": discard_autosave(key)}

    def _project_open(self, params: dict[str, Any]) -> dict[str, Any]:
        path = Path(self._param(params, "path", str))
        loaded = open_project(path)
        if self._open_project is not None and self._open_project.resolve() != path.resolve():
            release_lock(self._open_project)
        self._open_project = path
        dataset: Dataset | None = loaded["dataset"]
        source_dataset: Dataset | None = loaded["source_dataset"]
        results: list[dict[str, Any]] = loaded["results"]
        with self._lock:
            if dataset is not None:
                self._datasets[dataset.id] = dataset
            if source_dataset is not None:
                self._datasets[source_dataset.id] = source_dataset
            for res in results:
                self._results[str(res["result_id"])] = res
        return {
            "manifest": loaded["manifest"],
            "dataset": {"dataset_id": dataset.id, **dataset.meta} if dataset else None,
            "source_dataset": (
                {"dataset_id": source_dataset.id, **source_dataset.meta} if source_dataset else None
            ),
            "transforms": loaded["transforms"],
            "lock_warning": loaded["lock_warning"],
            "model": loaded["model"],
            "results": results,
            "narrative": loaded["narrative"],
            "path": loaded["path"],
        }

    def _diagnostics_export(self, params: dict[str, Any]) -> dict[str, Any]:
        """ADR-027: logs, versions, ModelSpec, settings, recent warnings; data only on request."""
        path = Path(self._param(params, "path", str))
        include_data = bool(params.get("include_data", False))
        dataset_id = params.get("dataset_id")
        with self._lock:
            dataset = self._datasets.get(dataset_id) if isinstance(dataset_id, str) else None
        try:
            worker = self._jobs.ensure_worker().versions
            versions: dict[str, Any] = {
                "r_version": worker.get("r"),
                "r_packages": worker.get("packages", {}),
            }
        except Exception as exc:  # noqa: BLE001 - a broken R must not block the diagnostic package
            log.warning("diagnostics.r_unavailable: %s", exc)
            versions = {"r_version": None, "r_error": str(exc)}
        model = params.get("model")
        settings = params.get("settings")
        return export_diagnostics(
            path,
            versions=versions,
            model=model if isinstance(model, dict) else None,
            settings=settings if isinstance(settings, dict) else None,
            dataset=dataset,
            include_data=include_data,
        )

    def _app_check_update(self, params: dict[str, Any]) -> dict[str, Any]:
        raw = params.get("manifest_path")
        path = Path(raw) if isinstance(raw, str) and raw.strip() else None
        return check_shared_update(__version__, path)

    def _app_prepare_update(self, params: dict[str, Any]) -> dict[str, str]:
        # No path parameter: only the configured release folder can supply what gets started.
        return prepare_update(__version__)

    def _profile_state(self) -> dict[str, Any]:
        profile, error = load_team_profile()
        return {
            "profile": profile,
            "standard": standard_thresholds(),
            "key": thresholds_key(profile),
            "error": error,
        }

    def _profile_get(self, params: dict[str, Any]) -> dict[str, Any]:
        return self._profile_state()

    def _profile_save(self, params: dict[str, Any]) -> dict[str, Any]:
        save_team_profile(self._param(params, "profile", dict))
        return self._profile_state()

    def _profile_import(self, params: dict[str, Any]) -> dict[str, Any]:
        import_team_profile(Path(self._param(params, "path", str)))
        return self._profile_state()

    def _profile_export(self, params: dict[str, Any]) -> dict[str, str]:
        return {"path": str(export_team_profile(Path(self._param(params, "path", str))))}
