"""The JSON Schemas are the RPC contract (docs/09): server, schemas and TypeScript must agree."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import jsonschema
import pytest
from samples import sample_result

from sematrix.errors import RWorkerError
from sematrix.rpc import tsgen
from sematrix.rpc.schema import bundle, definitions, methods, notifications
from sematrix.rpc.server import CAPABILITIES, Server


class NoWorker:
    """Stands in for R: these tests cover the methods that do not need it."""

    versions: dict[str, Any] = {}

    def __init__(self) -> None:
        raise RWorkerError("R_NOT_FOUND", "no R in unit tests")


def _validate(instance: Any, schema: dict[str, Any]) -> None:
    jsonschema.Draft202012Validator(bundle(schema)).validate(instance)


@pytest.fixture()
def server() -> tuple[Server, list[dict[str, Any]]]:
    sent: list[dict[str, Any]] = []
    return Server(sent.append, worker_factory=NoWorker), sent  # type: ignore[arg-type]


def _call(srv: tuple[Server, list[dict[str, Any]]], method: str, params: dict[str, Any]) -> Any:
    server, sent = srv
    _validate(params, methods()[method]["params"])
    server.handle_line(json.dumps({"jsonrpc": "2.0", "id": 1, "method": method, "params": params}))
    reply = sent.pop()
    assert "error" not in reply, reply
    _validate(reply["result"], methods()[method]["result"])
    return reply["result"]


def test_schemas_are_valid_json_schema() -> None:
    for name, schema in definitions().items():
        jsonschema.Draft202012Validator.check_schema(bundle(schema)), name
    for spec in methods().values():
        jsonschema.Draft202012Validator.check_schema(bundle(spec["params"]))
        jsonschema.Draft202012Validator.check_schema(bundle(spec["result"]))


def test_every_server_method_has_a_schema(
    server: tuple[Server, list[dict[str, Any]]],
) -> None:
    assert set(server[0]._methods) == set(methods())
    for capability in CAPABILITIES:
        assert capability.split(":")[0] in methods()


def test_generated_typescript_is_up_to_date() -> None:
    assert tsgen.OUTPUT.read_text(encoding="utf-8") == tsgen.generate(), (
        "run: .venv\\Scripts\\python -m sematrix.rpc.tsgen"
    )


def test_sample_result_matches_analysis_result_schema() -> None:
    _validate(sample_result(), {"$ref": "#/$defs/AnalysisResult"})


def test_outputs_of_methods_without_r_match_their_schema(
    server: tuple[Server, list[dict[str, Any]]], tmp_path: Path
) -> None:
    csv = tmp_path / "data survei.csv"
    csv.write_text("x1;x2;y1\n1,5;2;3\n2;-99;4\n3;4;5\n", encoding="utf-8")
    ds = _call(server, "data.import", {"path": str(csv), "missing_markers": [-99]})
    _call(server, "data.preview", {"dataset_id": ds["dataset_id"], "limit": 2})
    model = {
        "version": 1,
        "constructs": [
            {"id": "X", "indicators": ["x1", "x2"], "mode": "reflective"},
            {"id": "Y", "indicators": ["y1"], "mode": "single_item"},
        ],
        "paths": [{"from": "X", "to": "Y"}],
    }
    _call(server, "model.validate", {"model": model})

    result = sample_result()
    server[0]._store_result(result)  # stands in for a finished job
    rid = result["result_id"]
    _call(server, "result.get", {"result_id": rid, "tables": ["htmt"]})
    _call(server, "interpret.evaluate", {"result_id": rid})
    nar = _call(server, "narrative.generate", {"result_ids": [rid], "language": "id"})
    _call(server, "export.xlsx", {"path": str(tmp_path / "out.xlsx"), "result_ids": [rid]})
    _call(
        server,
        "export.docx",
        {"path": str(tmp_path / "out.docx"), "narrative_text": nar["text"], "result_ids": [rid]},
    )
    saved = _call(
        server,
        "project.save",
        {
            "path": str(tmp_path / "studi.smtr"),
            "dataset_id": ds["dataset_id"],
            "model": {**{k: model[k] for k in ("constructs", "paths")}, "layout": {}},
            "result_ids": [rid],
            "narrative": nar,
        },
    )
    _call(server, "project.open", {"path": saved["path"]})
    diag = _call(server, "diagnostics.export", {"path": str(tmp_path / "diag.zip"), "model": model})
    assert diag["includes_data"] is False
    _call(server, "job.cancel", {"job_id": "j_unknown"})
    _call(server, "result.release", {"result_id": rid})


def test_notification_schemas_accept_what_the_queue_sends() -> None:
    sent = {
        "job.progress": {"job_id": "j_1", "fraction": 0.4, "eta_seconds": None},
        "job.done": {"job_id": "j_1", "result_id": "r_1"},
        "job.failed": {
            "job_id": "j_1",
            "error": {"code": "JOB_CANCELLED", "message": "job was cancelled", "detail": None},
        },
    }
    assert set(sent) == set(notifications())
    for name, params in sent.items():
        _validate(params, notifications()[name])


def test_model_validate_reports_cb_rules_apart(server: tuple[Server, list[dict[str, Any]]]) -> None:
    """K8: a CFA without paths is not a PLS model but is a valid CB-SEM model."""
    cfa = {
        "version": 1,
        "constructs": [
            {"id": "F", "indicators": ["x1", "x2", "x3"], "mode": "reflective"},
            {"id": "G", "indicators": ["y1", "y2", "y3"], "mode": "reflective"},
        ],
        "paths": [],
        "covariances": [{"a": "x1", "b": "x2"}],
    }
    report = _call(server, "model.validate", {"model": cfa})
    assert report["valid"] is False and report["errors"]
    assert report["cb_valid"] is True and report["cb_errors"] == []


def test_case_filter_through_rpc_and_project(
    server: tuple[Server, list[dict[str, Any]]], tmp_path: Path
) -> None:
    """ADR-062: a filter is a transform step, so the data set id, preview and project follow it."""
    csv = tmp_path / "survei.csv"
    csv.write_text("gender,x1,x2\nL,1,2\nP,2,3\nP,4,\n", encoding="utf-8")
    ds = _call(server, "data.import", {"path": str(csv)})
    ops = [
        {
            "op": "filter",
            "combine": "all",
            "conditions": [
                {"column": "gender", "operator": "eq", "value": "P"},
                {"column": "x2", "operator": "present"},
            ],
        }
    ]
    out = _call(
        server, "data.transform", {"source_dataset_id": ds["dataset_id"], "operations": ops}
    )
    assert (out["rows"], out["source_rows"]) == (1, 3)
    preview = _call(server, "data.preview", {"dataset_id": out["dataset_id"], "limit": 10})
    assert preview["total_rows"] == 1
    saved = _call(
        server,
        "project.save",
        {
            "path": str(tmp_path / "filter.smtr"),
            "dataset_id": out["dataset_id"],
            "source_dataset_id": ds["dataset_id"],
            "transforms": ops,
            "model": {"constructs": [], "paths": [], "layout": {}},
            "result_ids": [],
        },
    )
    opened = _call(server, "project.open", {"path": saved["path"]})
    assert opened["dataset"]["dataset_id"] == out["dataset_id"]
    assert opened["dataset"]["rows"] == 1
    assert opened["source_dataset"]["rows"] == 3
    assert opened["transforms"] == ops
