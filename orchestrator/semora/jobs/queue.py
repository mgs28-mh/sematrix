"""Job queue: one background thread, one warm R worker, progress and cancel (docs/02)."""

from __future__ import annotations

import logging
import queue
import threading
import uuid
from collections.abc import Callable
from dataclasses import dataclass
from typing import Any

from semora.errors import SemoraError
from semora.jobs.rworker_client import RWorker

log = logging.getLogger("semora.jobs")

Progress = Callable[[dict[str, Any]], None]
JobFn = Callable[[RWorker, Progress], dict[str, Any]]
Notify = Callable[[str, dict[str, Any]], None]


@dataclass
class Job:
    id: str
    kind: str
    run: JobFn
    state: str = "queued"  # queued | running | done | failed | cancelled
    cancelled: bool = False


class JobManager:
    """Runs jobs one at a time on a warm R worker.

    Cancel kills the worker together with its child processes and a fresh worker is started
    for the next job: R cannot be interrupted reliably, killing is simple and safe.
    """

    def __init__(
        self,
        worker_factory: Callable[[], RWorker],
        notify: Notify,
        store_result: Callable[[dict[str, Any]], str],
    ) -> None:
        self._worker_factory = worker_factory
        self._notify = notify
        self._store_result = store_result
        self._lock = threading.RLock()
        self._queue: queue.Queue[Job | None] = queue.Queue()
        self._jobs: dict[str, Job] = {}
        self._worker: RWorker | None = None
        self._current: Job | None = None
        self._thread = threading.Thread(target=self._loop, name="semora-jobs", daemon=True)
        self._thread.start()

    def ensure_worker(self) -> RWorker:
        """Return the warm worker, starting it if needed."""
        with self._lock:
            if self._worker is None:
                worker = self._worker_factory()
                worker.start()
                self._worker = worker
            return self._worker

    def submit(self, kind: str, run: JobFn) -> str:
        job = Job(id=f"j_{uuid.uuid4().hex[:12]}", kind=kind, run=run)
        with self._lock:
            self._jobs[job.id] = job
        self._queue.put(job)
        return job.id

    def cancel(self, job_id: str) -> bool:
        """Cancel a queued or running job. Returns False if it is unknown or already finished."""
        with self._lock:
            job = self._jobs.get(job_id)
            if job is None or job.state not in ("queued", "running"):
                return False
            job.cancelled = True
            if self._current is job and self._worker is not None:
                self._worker.kill()
                self._worker = None
            return True

    def shutdown(self) -> None:
        self._queue.put(None)
        with self._lock:
            for job in self._jobs.values():
                if job.state in ("queued", "running"):
                    job.cancelled = True
            if self._worker is not None:
                if self._current is not None:
                    self._worker.kill()
                else:
                    self._worker.close()
                self._worker = None
        self._thread.join(timeout=15)

    def _loop(self) -> None:
        while True:
            job = self._queue.get()
            if job is None:
                return
            self._run(job)

    def _run(self, job: Job) -> None:
        with self._lock:
            if job.cancelled:
                job.state = "cancelled"
                self._fail(job, "JOB_CANCELLED", "job was cancelled")
                return
            job.state = "running"
            self._current = job
        try:
            worker = self.ensure_worker()

            def on_progress(message: dict[str, Any]) -> None:
                self._notify(
                    "job.progress",
                    {
                        "job_id": job.id,
                        "fraction": message.get("fraction"),
                        "eta_seconds": message.get("eta_seconds"),
                    },
                )

            result = job.run(worker, on_progress)
        except SemoraError as exc:
            with self._lock:
                self._current = None
                if job.cancelled:
                    job.state = "cancelled"
                    self._fail(job, "JOB_CANCELLED", "job was cancelled")
                    return
                if exc.code in ("R_WORKER_DIED", "R_WORKER_TIMEOUT"):
                    self._worker = None
                job.state = "failed"
            self._fail(job, exc.code, exc.message, exc.detail)
            return
        except Exception as exc:  # noqa: BLE001 - a job must never take the server down
            log.exception("job.crashed %s", job.id)
            with self._lock:
                self._current = None
                job.state = "failed"
            self._fail(job, "INTERNAL_ERROR", str(exc))
            return
        with self._lock:
            self._current = None
            if job.cancelled:
                job.state = "cancelled"
                self._fail(job, "JOB_CANCELLED", "job was cancelled")
                return
            job.state = "done"
        result_id = self._store_result(result)
        self._notify("job.done", {"job_id": job.id, "result_id": result_id})

    def _fail(self, job: Job, code: str, message: str, detail: str | None = None) -> None:
        log.warning("job.failed %s %s %s: %s", job.id, job.kind, code, message)
        self._notify(
            "job.failed",
            {"job_id": job.id, "error": {"code": code, "message": message, "detail": detail}},
        )
