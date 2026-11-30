"""The sidecar as Electron will use it: `python -m sematrix` over stdin/stdout (docs/09)."""

from __future__ import annotations

import json
import queue
import subprocess
import sys
import threading
import time
from collections.abc import Iterator
from pathlib import Path
from typing import Any

import jsonschema
import pytest
from conftest import CORE_PATHS, REFLECTIVE

from sematrix.result.catalog import load_catalog
from sematrix.rpc.schema import bundle, methods, notifications

pytestmark = pytest.mark.protocol

HERE = Path(__file__).parent
MODEL = {"constructs": REFLECTIVE, "paths": CORE_PATHS}
# Groups of catalog/pls_algorithm.json: every table of that file is in a pls.run result.
PLS_RUN_GROUPS = {"Algorithm", "Final results", "Quality criteria"}


def _checked(message: dict[str, Any]) -> dict[str, Any]:
    """Notifications sent by the real engine must match their schema."""
    name = message.get("method")
    if isinstance(name, str):
        jsonschema.validate(message["params"], bundle(notifications()[name]))
    return message


class Sidecar:
    """Minimal JSON-RPC client. Every stdout line must be valid JSON, or the protocol is broken."""

    def __init__(self) -> None:
        self.proc = subprocess.Popen(
            [sys.executable, "-m", "sematrix"],
            stdin=subprocess.PIPE,
            stdout=subprocess.PIPE,
            stderr=subprocess.DEVNULL,
        )
        self._inbox: queue.Queue[dict[str, Any]] = queue.Queue()
        self._pending: list[dict[str, Any]] = []
        self.bad_lines: list[str] = []
        self._next_id = 0
        threading.Thread(target=self._read, daemon=True).start()

    def _read(self) -> None:
        assert self.proc.stdout is not None
        for raw in self.proc.stdout:
            text = raw.decode("utf-8", errors="replace").strip()
            try:
                self._inbox.put(json.loads(text))
            except json.JSONDecodeError:
                self.bad_lines.append(text)

    def send_raw(self, text: str) -> None:
        assert self.proc.stdin is not None
        self.proc.stdin.write((text + "\n").encode("utf-8"))
        self.proc.stdin.flush()

    def _take(self, match: Any, timeout: float) -> dict[str, Any]:
        deadline = time.monotonic() + timeout
        while True:
            for i, message in enumerate(self._pending):
                if match(message):
                    return _checked(self._pending.pop(i))
            remaining = deadline - time.monotonic()
            if remaining <= 0:
                raise TimeoutError("no matching message from the sidecar")
            try:
                self._pending.append(self._inbox.get(timeout=remaining))
            except queue.Empty as exc:
                raise TimeoutError("no matching message from the sidecar") from exc

    def call(
        self, method: str, params: dict[str, Any] | None = None, timeout: float = 120
    ) -> dict[str, Any]:
        self._next_id += 1
        request_id = self._next_id
        self.send_raw(
            json.dumps(
                {"jsonrpc": "2.0", "id": request_id, "method": method, "params": params or {}}
            )
        )
        return self._take(lambda m: m.get("id") == request_id and "method" not in m, timeout)

    def result(
        self, method: str, params: dict[str, Any] | None = None, timeout: float = 120
    ) -> Any:
        reply = self.call(method, params, timeout)
        assert "error" not in reply, reply
        # Every real reply must match the contract in orchestrator/sematrix/rpc/schemas (docs/09).
        jsonschema.validate(reply["result"], bundle(methods()[method]["result"]))
        return reply["result"]

    def notification(self, method: str, job_id: str, timeout: float = 300) -> dict[str, Any]:
        message = self._take(
            lambda m: m.get("method") == method and m["params"]["job_id"] == job_id, timeout
        )
        return dict(message["params"])

    def finished(self, job_id: str, timeout: float = 300) -> tuple[str, dict[str, Any]]:
        message = self._take(
            lambda m: (
                m.get("method") in ("job.done", "job.failed") and m["params"]["job_id"] == job_id
            ),
            timeout,
        )
        return str(message["method"]), dict(message["params"])


@pytest.fixture(scope="module")
def sidecar() -> Iterator[Sidecar]:
    client = Sidecar()
    try:
        yield client
    finally:
        try:
            client.call("engine.shutdown", timeout=10)
            client.proc.wait(timeout=30)
        except (OSError, TimeoutError, subprocess.TimeoutExpired):
            client.proc.kill()


@pytest.fixture(scope="module")
def dataset_id(sidecar: Sidecar) -> str:
    imported = sidecar.result(
        "data.import", {"path": str(HERE / "datasets" / "corp_rep.csv"), "missing_markers": [-99]}
    )
    assert imported["rows"] == 344
    assert imported["options"]["delimiter"] == ","
    cusa = next(c for c in imported["columns"] if c["name"] == "cusa")
    assert cusa["type"] == "numeric" and cusa["missing"] > 0
    return str(imported["dataset_id"])


def test_hello_reports_versions(sidecar: Sidecar) -> None:
    hello = sidecar.result("engine.hello")
    assert hello["protocol_version"] == 1
    assert hello["r_version"].startswith("4.4")
    assert hello["r_packages"]["seminr"] and hello["r_packages"]["lavaan"]
    assert "pls.bootstrap" in hello["capabilities"]


def test_protocol_errors(sidecar: Sidecar, dataset_id: str) -> None:
    sidecar.send_raw("this is not json")
    parse = sidecar._take(lambda m: m.get("error", {}).get("code") == -32700, 30)
    assert parse["id"] is None
    assert sidecar.call("no.such.method")["error"]["code"] == -32601
    assert sidecar.call("result.get", {})["error"]["code"] == -32602
    unknown = sidecar.call("pls.run", {"dataset_id": "d_missing", "model": MODEL})["error"]
    assert unknown["code"] == -32000 and unknown["data"]["code"] == "DATA_NOT_FOUND"
    cyclic = {**MODEL, "paths": CORE_PATHS + [{"from": "CUSL", "to": "COMP"}]}
    error = sidecar.call("pls.run", {"dataset_id": dataset_id, "model": cyclic})["error"]
    assert error["data"]["code"] == "MODEL_CYCLE"
    bad = sidecar.call(
        "pls.run", {"dataset_id": dataset_id, "model": MODEL, "settings": {"weighting": "x"}}
    )
    assert bad["error"]["data"]["code"] == "SETTING_INVALID"


def test_model_validate(sidecar: Sidecar) -> None:
    assert sidecar.result("model.validate", {"model": MODEL}) == {
        "valid": True,
        "errors": [],
        "cb_valid": True,
        "cb_errors": [],
    }
    # Without paths PLS cannot run, but the model is a CFA that CB-SEM can fit (ADR-059).
    broken = sidecar.result("model.validate", {"model": {**MODEL, "paths": []}})
    assert broken["valid"] is False and broken["errors"][0]["code"] == "MODEL_NO_PATHS"
    assert broken["cb_valid"] is True and broken["cb_errors"] == []


def test_run_job_and_fetch_result(sidecar: Sidecar, dataset_id: str) -> None:
    job_id = sidecar.result("pls.run", {"dataset_id": dataset_id, "model": MODEL})["job_id"]
    method, params = sidecar.finished(job_id)
    assert method == "job.done", params
    result_id = params["result_id"]
    part = sidecar.result("result.get", {"result_id": result_id, "tables": ["path_coefficients"]})
    assert list(part["tables"]) == ["path_coefficients"]
    rows = {(r[0], r[1]): r[2] for r in part["tables"]["path_coefficients"]["data"]}
    assert rows[("CUSA", "CUSL")] == pytest.approx(0.504, abs=0.0005)
    full = sidecar.result("result.get", {"result_id": result_id})
    expected = {name for name, t in load_catalog().items() if t.group in PLS_RUN_GROUPS}
    assert full["kind"] == "pls.run" and set(full["tables"]) == expected
    assert full["tables"]["htmt"]["data"][0][0] is None
    missing = sidecar.call("result.get", {"result_id": result_id, "tables": ["nope"]})["error"]
    assert missing["data"]["code"] == "RESULT_TABLE_NOT_FOUND"
    assert sidecar.result("result.release", {"result_id": result_id}) == {"released": True}
    assert (
        sidecar.call("result.get", {"result_id": result_id})["error"]["data"]["code"]
        == "RESULT_NOT_FOUND"
    )


def test_bootstrap_reports_progress(sidecar: Sidecar, dataset_id: str) -> None:
    settings = {"nboot": 300, "first_chunk": 100, "max_chunks": 3, "seed": 7}
    job_id = sidecar.result(
        "pls.bootstrap", {"dataset_id": dataset_id, "model": MODEL, "settings": settings}
    )["job_id"]
    first = sidecar.notification("job.progress", job_id)
    assert first["fraction"] == pytest.approx(1 / 3) and first["eta_seconds"] > 0
    method, params = sidecar.finished(job_id)
    assert method == "job.done", params
    result = sidecar.result(
        "result.get", {"result_id": params["result_id"], "tables": ["boot_path_coefficients"]}
    )
    assert result["seed"] == 7 and result["run_info"]["nboot"] == 300
    assert result["settings"]["nboot"] == 300 and result["settings"]["weighting"] == "path"


def test_cancel_kills_the_job_and_the_next_job_still_runs(
    sidecar: Sidecar, dataset_id: str
) -> None:
    job_id = sidecar.result(
        "pls.bootstrap", {"dataset_id": dataset_id, "model": MODEL, "settings": {"nboot": 50000}}
    )["job_id"]
    time.sleep(4)
    assert sidecar.result("job.cancel", {"job_id": job_id}) == {"cancelled": True}
    method, params = sidecar.finished(job_id, timeout=60)
    assert method == "job.failed" and params["error"]["code"] == "JOB_CANCELLED"
    assert sidecar.result("job.cancel", {"job_id": job_id}) == {"cancelled": False}

    next_job = sidecar.result("pls.run", {"dataset_id": dataset_id, "model": MODEL})["job_id"]
    method, params = sidecar.finished(next_job)
    assert method == "job.done", params


def test_stdout_carried_only_protocol_lines(sidecar: Sidecar) -> None:
    assert sidecar.bad_lines == []


def test_what_if_refits_through_the_real_engine(sidecar: Sidecar, dataset_id: str) -> None:
    """The unit tests replace the refit, so nobody saw that its R worker was never started."""
    weak = {"id": "QUAL", "indicators": [f"qual_{i}" for i in range(1, 9)], "mode": "reflective"}
    model = {
        "constructs": [weak, *REFLECTIVE],
        "paths": [{"from": "QUAL", "to": "COMP"}, *CORE_PATHS],
    }
    job = sidecar.result("pls.run", {"dataset_id": dataset_id, "model": model})["job_id"]
    method, params = sidecar.finished(job)
    assert method == "job.done", params
    advice = sidecar.result(
        "interpret.recommend",
        {"result_id": params["result_id"], "dataset_id": dataset_id, "model": model},
    )
    assert advice["what_if"]
    assert advice["what_if"][0]["ave_after"] is not None


def test_calculator_answers_while_a_bootstrap_runs(sidecar: Sidecar, dataset_id: str) -> None:
    settings = {"nboot": 600, "first_chunk": 200, "max_chunks": 3}
    job = sidecar.result(
        "pls.bootstrap", {"dataset_id": dataset_id, "model": MODEL, "settings": settings}
    )["job_id"]
    assert sidecar.result("sample.cb_power", {"df": 100})["min_n"] == 132
    method, params = sidecar.finished(job)
    assert method == "job.done", params


def test_data_describe_job(sidecar: Sidecar, dataset_id: str) -> None:
    job_id = sidecar.result("data.describe", {"dataset_id": dataset_id})["job_id"]
    method, params = sidecar.finished(job_id)
    assert method == "job.done", params
    result = sidecar.result("result.get", {"result_id": params["result_id"]})
    assert result["kind"] == "data.describe"
    expected = {name for name, d in load_catalog().items() if d.group == "Descriptives"}
    assert set(result["tables"]) == expected
    names = [row[0] for row in result["tables"]["descriptives"]["data"]]
    assert "comp_1" in names and "cusa" in names
