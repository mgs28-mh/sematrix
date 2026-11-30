"""Job queue over a small pool of warm R workers, with progress and cancel (docs/02, ADR-055)."""

from __future__ import annotations

import logging
import os
import threading
import uuid
from collections import deque
from collections.abc import Callable
from dataclasses import dataclass
from typing import Any

from sematrix.errors import RWorkerError, SematrixError
from sematrix.jobs.rworker_client import RWorker

log = logging.getLogger("sematrix.jobs")

Progress = Callable[[dict[str, Any]], None]
JobFn = Callable[[RWorker, Progress], dict[str, Any]]
Notify = Callable[[str, dict[str, Any]], None]

_DEAD = ("R_WORKER_DIED", "R_WORKER_TIMEOUT")


def pool_size(cpus: int | None = None) -> int:
    """Most job workers at once: max(1, min(2, cpu / 4)) (docs/02)."""
    return max(1, min(2, (cpus or os.cpu_count() or 1) // 4))


@dataclass
class Job:
    id: str
    kind: str
    run: JobFn
    state: str = "queued"  # queued | running | done | failed | cancelled
    cancelled: bool = False


class JobManager:
    """Runs jobs on up to `workers` R workers, and quick calls on a worker of their own.

    A worker speaks one request at a time, so nothing but the thread of its slot talks to a job
    worker. `call()` is for the short requests that must answer while a job runs. Workers start
    on first use, and the lowest idle slot takes the next job, so jobs in a row share one warm
    worker.

    Cancel kills the worker together with its child processes and a fresh worker is started
    for the next job: R cannot be interrupted reliably, killing is simple and safe.
    """

    def __init__(
        self,
        worker_factory: Callable[[], RWorker],
        notify: Notify,
        store_result: Callable[[dict[str, Any]], str],
        workers: int | None = None,
    ) -> None:
        self._worker_factory = worker_factory
        self._notify = notify
        self._store_result = store_result
        size = max(1, workers if workers is not None else pool_size())
        self._changed = threading.Condition(threading.RLock())
        self._pending: deque[Job] = deque()
        self._jobs: dict[str, Job] = {}
        self._running: dict[int, Job] = {}
        self._workers: list[RWorker | None] = [None] * size
        # Starting R takes seconds: that wait must not hold up cancel or submit.
        self._starting = [threading.Lock() for _ in range(size)]
        self._quick: RWorker | None = None
        self._quick_lock = threading.Lock()
        self._stopping = False
        self._threads = [
            threading.Thread(target=self._loop, args=(i,), name=f"sematrix-jobs-{i}", daemon=True)
            for i in range(size)
        ]
        for thread in self._threads:
            thread.start()

    def ensure_worker(self, slot: int = 0) -> RWorker:
        """The warm worker of a slot, started if needed."""
        with self._starting[slot]:
            with self._changed:
                current = self._workers[slot]
            if current is not None:
                return current
            worker = self._worker_factory()
            worker.start()
            with self._changed:
                if self._stopping:
                    worker.kill()
                    raise RWorkerError("R_WORKER_DIED", "the engine is stopping")
                self._workers[slot] = worker
            return worker

    def call[T](self, fn: Callable[[RWorker], T]) -> T:
        """A short request on the quick-call worker, one at a time, independent of the jobs."""
        with self._quick_lock:
            worker = self._quick
            if worker is None:
                worker = self._worker_factory()
                worker.start()
                with self._changed:
                    if self._stopping:
                        worker.kill()
                        raise RWorkerError("R_WORKER_DIED", "the engine is stopping")
                    self._quick = worker
            try:
                return fn(worker)
            except RWorkerError as exc:
                if exc.code in _DEAD:
                    self._quick = None
                raise

    def submit(self, kind: str, run: JobFn) -> str:
        job = Job(id=f"j_{uuid.uuid4().hex[:12]}", kind=kind, run=run)
        with self._changed:
            self._jobs[job.id] = job
            self._pending.append(job)
            self._changed.notify_all()
        return job.id

    def cancel(self, job_id: str) -> bool:
        """Cancel a queued or running job. Returns False if it is unknown or already finished."""
        with self._changed:
            job = self._jobs.get(job_id)
            if job is None or job.state not in ("queued", "running"):
                return False
            job.cancelled = True
            if job in self._pending:
                self._pending.remove(job)
                job.state = "cancelled"
                self._fail(job, "JOB_CANCELLED", "job was cancelled")
                return True
            for slot, running in self._running.items():
                worker = self._workers[slot]
                if running is job and worker is not None:
                    worker.kill()
                    self._workers[slot] = None
            return True

    def shutdown(self) -> None:
        with self._changed:
            self._stopping = True
            for waiting in self._pending:
                waiting.cancelled = True
                waiting.state = "cancelled"
                self._fail(waiting, "JOB_CANCELLED", "job was cancelled")
            self._pending.clear()
            for job in self._running.values():
                job.cancelled = True
            for slot, worker in enumerate(self._workers):
                if worker is not None:
                    if slot in self._running:
                        worker.kill()
                    else:
                        worker.close()
                    self._workers[slot] = None
            quick, self._quick = self._quick, None
            self._changed.notify_all()
        if quick is not None:
            # A call in progress cannot be waited for; killing makes it fail at once.
            if self._quick_lock.acquire(blocking=False):
                quick.close()
                self._quick_lock.release()
            else:
                quick.kill()
        for thread in self._threads:
            thread.join(timeout=15)

    def _loop(self, slot: int) -> None:
        while True:
            with self._changed:
                while not self._stopping and not self._my_turn(slot):
                    self._changed.wait()
                if self._stopping:
                    return
                job = self._pending.popleft()
                job.state = "running"
                self._running[slot] = job
                self._changed.notify_all()
            self._run(slot, job)

    def _my_turn(self, slot: int) -> bool:
        if not self._pending or slot in self._running:
            return False
        return all(lower in self._running for lower in range(slot))

    def _run(self, slot: int, job: Job) -> None:
        def on_progress(message: dict[str, Any]) -> None:
            self._notify(
                "job.progress",
                {
                    "job_id": job.id,
                    "fraction": message.get("fraction"),
                    "eta_seconds": message.get("eta_seconds"),
                },
            )

        result: dict[str, Any] | None = None
        error: tuple[str, str, str | None] | None = None
        try:
            worker = self.ensure_worker(slot)
            if not job.cancelled:  # cancelled while R was starting
                result = job.run(worker, on_progress)
        except SematrixError as exc:
            error = (exc.code, exc.message, exc.detail)
        except Exception as exc:  # noqa: BLE001 - a job must never take the server down
            log.exception("job.crashed %s", job.id)
            error = ("INTERNAL_ERROR", str(exc), None)
        with self._changed:
            self._running.pop(slot, None)
            if error and error[0] in _DEAD:
                self._workers[slot] = None
            if job.cancelled or (error is None and result is None):
                job.state = "cancelled"
                error, result = ("JOB_CANCELLED", "job was cancelled", None), None
            else:
                job.state = "failed" if error else "done"
            self._changed.notify_all()
        if error:
            self._fail(job, *error)
        elif result is not None:
            result_id = self._store_result(result)
            self._notify("job.done", {"job_id": job.id, "result_id": result_id})

    def _fail(self, job: Job, code: str, message: str, detail: str | None = None) -> None:
        log.warning("job.failed %s %s %s: %s", job.id, job.kind, code, message)
        self._notify(
            "job.failed",
            {"job_id": job.id, "error": {"code": code, "message": message, "detail": detail}},
        )
