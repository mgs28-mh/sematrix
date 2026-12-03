"""End-to-end check of the packaged engine: frozen Python + portable R, started like the app.

Usage (from the repo root, after scripts/build-installer.ps1, scripts/mac/build-app.sh, or the
build-* scripts of one platform):
    .venv\\Scripts\\python scripts\\check-packaged.py [resources_dir]      (Windows)
    .venv/bin/python scripts/check-packaged.py [resources_dir]           (macOS)

resources_dir defaults to the unpacked app (build/installer/win-unpacked/resources, or
build/installer/mac*/SEMatrix.app/Contents/Resources), else build/. The environment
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


WINDOWS = sys.platform == "win32"


def resources_dir() -> Path:
    if len(sys.argv) > 1:
        return Path(sys.argv[1]).resolve()
    installer = REPO / "build" / "installer"
    if WINDOWS:
        unpacked = installer / "win-unpacked" / "resources"
    else:
        import platform

        # electron-builder: mac-arm64/ for arm64, mac/ for x64.
        arm = platform.machine().lower() in ("arm64", "aarch64")
        app = installer / ("mac-arm64" if arm else "mac") / "SEMatrix.app"
        unpacked = app / "Contents" / "Resources"
    return unpacked if unpacked.is_dir() else REPO / "build"


def rscript(res: Path) -> Path:
    """Same layout as bundledRscript in app/src/main/platform.ts."""
    if WINDOWS:
        return res / "r" / "bin" / "x64" / "Rscript.exe"
    return res / "r" / "bin" / "Rscript"


def engine_exe(res: Path) -> Path:
    return res / "orchestrator" / ("sematrix-engine.exe" if WINDOWS else "sematrix-engine")


def engine_env(res: Path) -> dict[str, str]:
    lib = str(res / "r" / "library")
    env = {k: v for k, v in os.environ.items() if not k.startswith(("R_", "SEMATRIX_", "RENV_"))}
    env.update(
        {
            "SEMATRIX_RSCRIPT": str(rscript(res)),
            "SEMATRIX_RWORKER_DIR": str(res / "rworker"),
            "R_LIBS": lib,
            "R_LIBS_USER": lib,
            "R_LIBS_SITE": lib,
            "SEMATRIX_R_VANILLA": "1",
            # Keep this check inside the repo, off drive C (the installed app uses the OS folders).
            "SEMATRIX_LOG_DIR": str(CACHE / "logs-packaged"),
            "SEMATRIX_TMP": str(CACHE / "tmp"),
            "SEMATRIX_WORK": str(CACHE / "work"),
        }
    )
    return env


class Engine:
    def __init__(self, res: Path) -> None:
        exe = engine_exe(res)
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


def _run_job(engine: Engine, method: str, params: dict[str, Any]) -> dict[str, Any]:
    job = engine.call(method, params)["result"]
    done = engine.wait(
        lambda m: m.get("method") in ("job.done", "job.failed")
        and m["params"]["job_id"] == job["job_id"],
        timeout=300,
    )
    if done["method"] != "job.done":
        raise SystemExit(f"{method} job failed: {done['params']}")
    return engine.call("result.get", {"result_id": done["params"]["result_id"]})["result"]


def _table_rows(result: dict[str, Any], table: str) -> list[dict[str, Any]]:
    tbl = result["tables"][table]
    return [dict(zip(tbl["columns"], row, strict=True)) for row in tbl["data"]]


def main() -> int:
    res = resources_dir()
    print(f"resources: {res}")
    expected_version = json.loads((REPO / "app" / "package.json").read_text(encoding="utf-8"))[
        "version"
    ]
    folder = CACHE / "tmp" / "Dàta Ñame survei"
    folder.mkdir(parents=True, exist_ok=True)
    data = folder / "corp rep.csv"
    shutil.copyfile(REPO / "validation" / "datasets" / "corp_rep.csv", data)
    docx_out = CACHE / "tmp" / "check-packaged.docx"
    docx_out.unlink(missing_ok=True)

    engine = Engine(res)
    try:
        hello = engine.call("engine.hello", {})["result"]
        if hello["app_version"] != expected_version:
            raise SystemExit(
                f"app_version = {hello['app_version']!r}, expected {expected_version!r}"
            )
        print(
            f"engine {hello['app_version']}, R {hello['r_version']}, "
            f"seminr {hello['r_packages'].get('seminr')}"
        )
        ds = engine.call("data.import", {"path": str(data), "missing_markers": [-99]})["result"]
        pls = _run_job(engine, "pls.run", {"dataset_id": ds["dataset_id"], "model": MODEL})
        cb = _run_job(engine, "cb.run", {"dataset_id": ds["dataset_id"], "model": MODEL})
        described = _run_job(engine, "data.describe", {"dataset_id": ds["dataset_id"]})

        draft = engine.call(
            "narrative.generate",
            {"result_ids": [described["result_id"], cb["result_id"], pls["result_id"]]},
        )["result"]
        docx = engine.call(
            "export.docx",
            {
                "path": str(docx_out),
                "narrative_text": draft["text"],
                "result_ids": [described["result_id"], cb["result_id"], pls["result_id"]],
            },
        )["result"]
    finally:
        engine.close()

    rows = {(r[0], r[1]): r[2] for r in pls["tables"]["path_coefficients"]["data"]}
    value = rows[("CUSA", "CUSL")]
    # Hair et al. (2022), SmartPLS 4: CUSA -> CUSL = 0.504 (simple model, mean replacement).
    if abs(value - 0.504) > 0.0005:
        raise SystemExit(f"PLS CUSA -> CUSL = {value}, expected 0.504")
    print(f"PLS CUSA -> CUSL = {value:.3f} (SmartPLS 4: 0.504) - OK")

    cb_rel = {r["construct"]: r for r in _table_rows(cb, "cb_reliability")}
    cusl_cr = cb_rel["CUSL"]["cr"]
    cusl_ave = cb_rel["CUSL"]["ave"]
    if cusl_cr is None or abs(cusl_cr - 0.856) > 0.001:
        raise SystemExit(f"CB CUSL CR = {cusl_cr}, expected 0.856")
    if cusl_ave is None or abs(cusl_ave - 0.658) > 0.001:
        raise SystemExit(f"CB CUSL AVE = {cusl_ave}, expected 0.658")
    print(f"CB CUSL CR = {cusl_cr:.3f} (0.856), AVE = {cusl_ave:.3f} (0.658) - OK")

    text = draft.get("text", "")
    if "seminr" not in text or "lavaan" not in text or "built-in" in text:
        raise SystemExit("Chapter IV narrative check failed")
    print("Chapter IV narrative (PLS + CB) - OK")

    docx_path = Path(docx["path"])
    if not docx_path.is_file() or docx_path.stat().st_size <= 10000:
        raise SystemExit(f"DOCX export missing or too small: {docx_path}")
    print(f"DOCX export ({docx_path.stat().st_size} bytes) - OK")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
