"""Jobs and quick R calls never share a worker's protocol (W5.6, ADR-055). No R needed."""

from __future__ import annotations

import json
import threading
import time
from collections.abc import Callable
from pathlib import Path
from typing import Any

import pytest

from sematrix.errors import RWorkerError
from sematrix.jobs.queue import JobManager, pool_size
from sematrix.jobs.rworker_client import job_timeout
from sematrix.rpc.server import Server

WAIT = 5.0


class FakeWorker:
    made: list[FakeWorker] = []

    def __init__(self) -> None:
        self.versions: dict[str, Any] = {"r": "4.4.3", "packages": {}}
        self.killed = threading.Event()
        self.closed = False
        self.calls: list[str] = []
        FakeWorker.made.append(self)

    def start(self) -> None:
        return None

    def request(self, fn: str, args: dict[str, Any]) -> dict[str, Any]:
        self.calls.append(fn)
        return {"meta": {"power": 0.9, "min_n": 132}}

    def close(self) -> None:
        self.closed = True

    def kill(self) -> None:
        self.killed.set()


@pytest.fixture(autouse=True)
def _fresh() -> None:
    FakeWorker.made = []


def _manager(workers: int = 1) -> tuple[JobManager, list[tuple[str, dict[str, Any]]]]:
    sent: list[tuple[str, dict[str, Any]]] = []
    manager = JobManager(
        FakeWorker,  # type: ignore[arg-type]
        lambda method, params: sent.append((method, params)),
        lambda result: str(result["result_id"]),
        workers=workers,
    )
    return manager, sent


def _until(check: Callable[[], bool]) -> None:
    end = time.monotonic() + WAIT
    while not check():
        assert time.monotonic() < end, "timed out"
        time.sleep(0.01)


def test_pool_size_follows_docs02() -> None:
    assert [pool_size(n) for n in (1, 4, 7, 8, 32)] == [1, 1, 1, 2, 2]


def test_a_quick_call_does_not_use_the_worker_of_a_running_job() -> None:
    manager, _ = _manager()
    release = threading.Event()
    seen: list[Any] = []

    def job(worker: Any, _progress: Any) -> dict[str, Any]:
        seen.append(worker)
        release.wait(WAIT)
        return {"result_id": "r_1"}

    manager.submit("pls.bootstrap", job)
    _until(lambda: bool(seen))
    quick = manager.call(lambda worker: worker)
    assert quick is not seen[0]
    release.set()
    manager.shutdown()
    assert quick.closed


def test_two_jobs_run_at_once_on_two_workers() -> None:
    manager, sent = _manager(workers=2)
    both = threading.Barrier(2, timeout=WAIT)
    used: list[int] = []

    def job(worker: Any, _progress: Any) -> dict[str, Any]:
        used.append(id(worker))
        both.wait()
        return {"result_id": f"r_{len(used)}"}

    manager.submit("a", job)
    manager.submit("b", job)
    _until(lambda: len(sent) == 2)
    assert [method for method, _ in sent] == ["job.done", "job.done"]
    assert len(set(used)) == 2
    manager.shutdown()


def test_jobs_in_a_row_keep_the_warm_worker() -> None:
    manager, sent = _manager(workers=2)
    for i in range(3):
        manager.submit("a", lambda worker, _p: {"result_id": "r"})
        _until(lambda done=i + 1: len(sent) == done)
    assert len(FakeWorker.made) == 1
    manager.shutdown()


def test_cancel_kills_only_the_worker_of_that_job() -> None:
    manager, sent = _manager(workers=2)
    running: dict[str, FakeWorker] = {}
    release = threading.Event()

    def stuck(worker: Any, _progress: Any) -> dict[str, Any]:
        running["stuck"] = worker
        worker.killed.wait(WAIT)
        raise RWorkerError("R_WORKER_DIED", "killed")

    def other(worker: Any, _progress: Any) -> dict[str, Any]:
        running["other"] = worker
        release.wait(WAIT)
        return {"result_id": "r_2"}

    first = manager.submit("a", stuck)
    _until(lambda: "stuck" in running)
    manager.submit("b", other)
    _until(lambda: "other" in running)
    assert manager.cancel(first)
    _until(lambda: len(sent) == 1)
    assert sent[0][1]["error"]["code"] == "JOB_CANCELLED"
    assert not running["other"].killed.is_set()
    release.set()
    _until(lambda: len(sent) == 2)
    assert sent[1][0] == "job.done"
    manager.shutdown()


def test_cancelling_a_queued_job_answers_at_once() -> None:
    manager, sent = _manager()
    release = threading.Event()

    def job(worker: Any, _progress: Any) -> dict[str, Any]:
        release.wait(WAIT)
        return {"result_id": "r"}

    manager.submit("a", job)
    waiting = manager.submit("b", job)
    assert manager.cancel(waiting)
    assert sent[0][1]["job_id"] == waiting
    assert not manager.cancel(waiting)
    release.set()
    manager.shutdown()


def test_the_calculator_does_not_block_the_engine() -> None:
    """It used to read the replies of a running job and froze every later request."""
    answered = threading.Event()
    sent: list[dict[str, Any]] = []
    release = threading.Event()

    class SlowWorker(FakeWorker):
        def request(self, fn: str, args: dict[str, Any]) -> dict[str, Any]:
            release.wait(WAIT)
            return super().request(fn, args)

    def send(message: dict[str, Any]) -> None:
        sent.append(message)
        if message.get("id") == 1:
            answered.set()

    server = Server(send, worker_factory=SlowWorker)  # type: ignore[arg-type]
    for request_id, method, params in (
        (1, "sample.cb_power", {"df": 100}),
        (2, "job.cancel", {"job_id": "j_none"}),
    ):
        line = {"jsonrpc": "2.0", "id": request_id, "method": method, "params": params}
        server.handle_line(json.dumps(line))
    assert [m["id"] for m in sent] == [2]
    release.set()
    assert answered.wait(WAIT)
    assert sent[1]["result"]["min_n"] == 132
    server.close()


@pytest.mark.parametrize(
    ("raw", "seconds"),
    [("", 1800), ("60", 60), ("-5", 1800), ("nan", 1800), ("inf", 1800), ("x", 1800)],
)
def test_a_bad_timeout_setting_falls_back(
    monkeypatch: pytest.MonkeyPatch, raw: str, seconds: float
) -> None:
    monkeypatch.setenv("SEMATRIX_JOB_TIMEOUT", raw)
    assert job_timeout() == seconds


def test_clean_tmp_removes_job_and_update_folders(tmp_path: Path) -> None:
    from sematrix.paths import clean_tmp

    (tmp_path / "deadbeef").mkdir()
    (tmp_path / "update").mkdir()
    (tmp_path / "update" / "SEMatrix-Setup.exe").write_bytes(b"x")
    (tmp_path / "keep_me").mkdir()
    removed = clean_tmp(tmp_path)
    assert removed == 2
    assert not (tmp_path / "deadbeef").exists()
    assert not (tmp_path / "update").exists()
    assert (tmp_path / "keep_me").exists()
