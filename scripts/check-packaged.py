"""End-to-end check of the packaged engine: frozen Python + portable R, started like the app.

Usage (from the repo root, after scripts/build-installer.ps1 or the two build-*.ps1 scripts):
    .venv\\Scripts\\python scripts\\check-packaged.py [resources_dir]

resources_dir defaults to build\\installer\\win-unpacked\\resources, else build\\. The environment
mirrors app/src/main/engine.ts (packaged branch). The data file is copied to a folder whose name has
a space and non-ASCII letters, and the PLS result is compared with SmartPLS 4 (Hair et al., 2022).
Standard library only.
"""

from __future__ import annotations

import json
import os
import queue
import shutil
import subprocess
import sys
import threading
from pathlib import Path
from typing import Any

REPO = Path(__file__).resolve().parents[1]
CACHE = REPO / ".cache"


def resources_dir() -> Path:
    if len(sys.argv) > 1:
        return Path(sys.argv[1]).resolve()
    unpacked = REPO / "build" / "installer" / "win-unpacked" / "resources"
    return unpacked if unpacked.is_dir() else REPO / "build"


def engine_env(res: Path) -> dict[str, str]:
    lib = str(res / "r" / "library")
    env = {k: v for k, v in os.environ.items() if not k.startswith(("R_", "SEMORA_", "RENV_"))}
    env.update(
        {
            "SEMORA_RSCRIPT": str(res / "r" / "bin" / "x64" / "Rscript.exe"),
            "SEMORA_RWORKER_DIR": str(res / "rworker"),
            "R_LIBS": lib,
            "R_LIBS_USER": lib,
            "R_LIBS_SITE": lib,
            "SEMORA_R_VANILLA": "1",
            # Keep this check off drive C (the installed app uses %APPDATA% / %LOCALAPPDATA%).
            "SEMORA_LOG_DIR": str(CACHE / "logs-packaged"),
            "SEMORA_TMP": str(CACHE / "tmp"),
        }
    )
    return env


class Engine:
    def __init__(self, res: Path) -> None:
        exe = res / "orchestrator" / "semora-engine.exe"
        if not exe.is_file():
            raise SystemExit(f"engine not found: {exe}")
        self.proc = subprocess.Popen(
            [str(exe)],
            cwd=str(exe.parent),
            env=engine_env(res),
            stdin=subprocess.PIPE,
            stdout=subprocess.PIPE,
            stderr=subprocess.DEVNULL,
        )
        self.inbox: queue.Queue[dict[str, Any]] = queue.Queue()
        self.next_id = 0
        threading.Thread(target=self._read, daemon=True).start()

    def _read(self) -> None:
        assert self.proc.stdout is not None
        for raw in self.proc.stdout:
            self.inbox.put(json.loads(raw))

    def call(self, method: str, params: dict[str, Any], timeout: float = 240) -> dict[str, Any]:
        self.next_id += 1
        request = {"jsonrpc": "2.0", "id": self.next_id, "method": method, "params": params}
        assert self.proc.stdin is not None
        self.proc.stdin.write((json.dumps(request) + "\n").encode("utf-8"))
        self.proc.stdin.flush()
        return self.wait(lambda m: m.get("id") == self.next_id, timeout)

    def wait(self, match: Any, timeout: float) -> dict[str, Any]:
        while True:
            message = self.inbox.get(timeout=timeout)
            if match(message):
                if "error" in message:
                    raise SystemExit(f"engine error: {message['error']}")
                return message

    def close(self) -> None:
        try:
            self.call("engine.shutdown", {}, timeout=30)
        finally:
            self.proc.wait(timeout=30)


MODEL = {
    "constructs": [
        {"id": "COMP", "indicators": ["comp_1", "comp_2", "comp_3"], "mode": "reflective"},
        {"id": "LIKE", "indicators": ["like_1", "like_2", "like_3"], "mode": "reflective"},
        {"id": "CUSA", "indicators": ["cusa"], "mode": "single_item"},
        {"id": "CUSL", "indicators": ["cusl_1", "cusl_2", "cusl_3"], "mode": "reflective"},
    ],
    "paths": [
        {"from": "COMP", "to": "CUSA"},
        {"from": "COMP", "to": "CUSL"},
        {"from": "LIKE", "to": "CUSA"},
        {"from": "LIKE", "to": "CUSL"},
        {"from": "CUSA", "to": "CUSL"},
    ],
}


def main() -> int:
    res = resources_dir()
    print(f"resources: {res}")
    folder = CACHE / "tmp" / "Dàta Ñame survei"
    folder.mkdir(parents=True, exist_ok=True)
    data = folder / "corp rep.csv"
    shutil.copyfile(REPO / "validation" / "datasets" / "corp_rep.csv", data)

    engine = Engine(res)
    try:
        hello = engine.call("engine.hello", {})["result"]
        print(f"engine {hello['app_version']}, R {hello['r_version']}, "
              f"seminr {hello['r_packages'].get('seminr')}")
        ds = engine.call("data.import", {"path": str(data), "missing_markers": [-99]})["result"]
        job = engine.call("pls.run", {"dataset_id": ds["dataset_id"], "model": MODEL})["result"]
        done = engine.wait(
            lambda m: m.get("method") in ("job.done", "job.failed")
            and m["params"]["job_id"] == job["job_id"],
            timeout=300,
        )
        if done["method"] != "job.done":
            raise SystemExit(f"job failed: {done['params']}")
        result = engine.call("result.get", {"result_id": done["params"]["result_id"]})["result"]
    finally:
        engine.close()

    rows = {(r[0], r[1]): r[2] for r in result["tables"]["path_coefficients"]["data"]}
    value = rows[("CUSA", "CUSL")]
    # Hair et al. (2022), SmartPLS 4: CUSA -> CUSL = 0.504 (simple model, mean replacement).
    if abs(value - 0.504) > 0.0005:
        raise SystemExit(f"CUSA -> CUSL = {value}, expected 0.504")
    print(f"CUSA -> CUSL = {value:.3f} (SmartPLS 4: 0.504) - packaged engine OK")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
