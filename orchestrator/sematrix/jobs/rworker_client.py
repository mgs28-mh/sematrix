"""Client for one warm R worker process (docs/02-architecture.md, ADR-017)."""

from __future__ import annotations

import json
import logging
import math
import os
import queue
import subprocess
import sys
import threading
from collections.abc import Callable
from pathlib import Path
from typing import IO, Any

from sematrix.errors import RWorkerError
from sematrix.profile import configured_timeout

MARK = "@@SEMATRIX@@ "
log = logging.getLogger("sematrix.rworker")


DEFAULT_JOB_TIMEOUT = 1800.0  # seconds of silence (docs/02)


def job_timeout() -> float:
    """SEMATRIX_JOB_TIMEOUT in seconds, else the team profile's, else 30 minutes."""
    try:
        seconds = float(os.environ.get("SEMATRIX_JOB_TIMEOUT", ""))
    except ValueError:
        seconds = 0.0
    if math.isfinite(seconds) and seconds > 0:
        return seconds
    return configured_timeout() or DEFAULT_JOB_TIMEOUT


def rworker_command(rscript: Path) -> list[str]:
    """`Rscript worker.R`; with SEMATRIX_R_VANILLA=1 (installed app) also `--vanilla`.

    --vanilla skips the user's .Rprofile/.Renviron so a personal R setup cannot change results
    (docs/13). Development keeps it off: rworker/.Rprofile activates renv.
    """
    vanilla = ["--vanilla"] if os.environ.get("SEMATRIX_R_VANILLA") == "1" else []
    return [str(rscript), *vanilla, "worker.R"]


class RWorker:
    """Runs `Rscript worker.R` and exchanges one JSON line per request.

    Only stdout lines that start with the marker are protocol. Everything else is kept as
    stray output and logged, so package chatter can never corrupt a response.
    """

    def __init__(self, rscript: Path, worker_dir: Path, startup_timeout: float = 180.0) -> None:
        self._rscript = rscript
        self._worker_dir = worker_dir
        self._startup_timeout = startup_timeout
        self._proc: subprocess.Popen[bytes] | None = None
        self._messages: queue.Queue[dict[str, Any] | None] = queue.Queue()
        self._next_id = 0
        self.stray_stdout: list[str] = []
        self.stderr_lines: list[str] = []
        self.versions: dict[str, Any] = {}

    def start(self) -> dict[str, Any]:
        if not self._rscript.exists():
            raise RWorkerError("R_NOT_FOUND", f"Rscript not found: {self._rscript}")
        self._proc = subprocess.Popen(
            rworker_command(self._rscript),
            cwd=str(self._worker_dir),
            stdin=subprocess.PIPE,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            # No console window for R when the engine runs without one (installed app).
            creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
        )
        assert self._proc.stdout is not None and self._proc.stderr is not None
        threading.Thread(target=self._pump_stdout, args=(self._proc.stdout,), daemon=True).start()
        threading.Thread(target=self._pump_stderr, args=(self._proc.stderr,), daemon=True).start()
        ready = self._next_message(self._startup_timeout)
        if ready.get("type") != "ready":
            raise RWorkerError("R_WORKER_PROTOCOL", f"expected ready message, got: {ready}")
        self.versions = ready.get("versions", {})
        return self.versions

    def request(
        self,
        fn: str,
        args: dict[str, Any],
        timeout: float | None = None,
        on_progress: Callable[[dict[str, Any]], None] | None = None,
    ) -> dict[str, Any]:
        """Send one request and wait for its result. Raises RWorkerError on error or timeout.

        `timeout` is the longest silence allowed; every progress message restarts it.
        """
        if timeout is None:
            timeout = job_timeout()
        proc = self._require_proc()
        self._next_id += 1
        request_id = self._next_id
        line = json.dumps({"id": request_id, "fn": fn, "args": args}, ensure_ascii=True)
        assert proc.stdin is not None
        try:
            proc.stdin.write((line + "\n").encode("ascii"))
            proc.stdin.flush()
        except OSError as exc:
            raise RWorkerError(
                "R_WORKER_DIED", "R worker is not running", self._stderr_tail()
            ) from exc
        while True:
            message = self._next_message(timeout)
            if message.get("id") != request_id:
                continue
            if message.get("type") == "progress":
                if on_progress is not None:
                    on_progress(message)
                continue
            if message.get("type") == "result":
                return message
            if message.get("type") == "error":
                raise RWorkerError(
                    str(message.get("code", "R_PKG_ERROR")),
                    str(message.get("message", "")),
                    str(message.get("call", "")),
                )

    def close(self) -> None:
        """Stop the worker. If it does not exit by itself, kill it with its children."""
        proc = self._proc
        if proc is None:
            return
        self._proc = None
        try:
            if proc.stdin is not None:
                proc.stdin.close()
            proc.wait(timeout=10)
        except (OSError, subprocess.TimeoutExpired):
            self._kill_tree(proc)

    def kill(self) -> None:
        """Cancel: kill the worker and its child processes (PSOCK nodes)."""
        proc = self._proc
        self._proc = None
        if proc is not None:
            self._kill_tree(proc)

    def __enter__(self) -> RWorker:
        self.start()
        return self

    def __exit__(self, *exc: object) -> None:
        self.close()

    def _require_proc(self) -> subprocess.Popen[bytes]:
        if self._proc is None or self._proc.poll() is not None:
            raise RWorkerError("R_WORKER_DIED", "R worker is not running", self._stderr_tail())
        return self._proc

    def _next_message(self, timeout: float) -> dict[str, Any]:
        try:
            message = self._messages.get(timeout=timeout)
        except queue.Empty as exc:
            self.kill()
            raise RWorkerError("R_WORKER_TIMEOUT", f"no response within {timeout:.0f} s") from exc
        if message is None:
            raise RWorkerError("R_WORKER_DIED", "R worker closed its output", self._stderr_tail())
        return message

    def _pump_stdout(self, stream: IO[bytes]) -> None:
        for raw in stream:
            text = raw.decode("utf-8", errors="replace").rstrip("\r\n")
            if text.startswith(MARK):
                try:
                    self._messages.put(json.loads(text[len(MARK) :]))
                except json.JSONDecodeError:
                    log.error("rworker.bad_protocol_line %s", text[:200])
            elif text:
                self.stray_stdout.append(text)
                log.info("rworker.stray_stdout %s", text)
        self._messages.put(None)

    def _pump_stderr(self, stream: IO[bytes]) -> None:
        for raw in stream:
            text = raw.decode("utf-8", errors="replace").rstrip("\r\n")
            self.stderr_lines.append(text)
            log.info("rworker.stderr %s", text)

    def _stderr_tail(self) -> str:
        return "\n".join(self.stderr_lines[-20:])

    @staticmethod
    def _kill_tree(proc: subprocess.Popen[bytes]) -> None:
        if sys.platform == "win32":
            subprocess.run(
                ["taskkill", "/PID", str(proc.pid), "/T", "/F"], capture_output=True, check=False
            )
        else:
            proc.kill()
        try:
            proc.wait(timeout=10)
        except subprocess.TimeoutExpired:
            log.error("rworker.kill_failed pid=%s", proc.pid)
