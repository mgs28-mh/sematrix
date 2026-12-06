"""Per-OS folders and process handling (ADR-061). The only module that branches on the platform.

| Folder | Windows | macOS |
|---|---|---|
| config (team profile) | %APPDATA%\\SEMatrix | ~/Library/Application Support/SEMatrix |
| work (autosave) | %LOCALAPPDATA%\\SEMatrix\\work | ~/Library/Application Support/SEMatrix/work |
| tmp (job files) | %LOCALAPPDATA%\\SEMatrix\\tmp | ~/Library/Caches/SEMatrix/tmp |
| logs | %APPDATA%\\SEMatrix\\logs | ~/Library/Logs/SEMatrix |

Every folder function takes `platform` (default `sys.platform`) and `env` and returns a pure path of
that OS, so tests check both OSes on any machine; callers wrap it in `Path`. The SEMATRIX_*
overrides are read by the callers, not here.
"""

from __future__ import annotations

import os
import signal
import subprocess
import sys
from collections.abc import Mapping
from pathlib import Path, PurePath, PurePosixPath, PureWindowsPath
from typing import Any

APP_NAME = "SEMatrix"
REPO_ROOT = Path(__file__).resolve().parents[2]
R_VERSION = "4.4.3"
# Where CRAN's macOS installer puts R (development only; the app bundles its own R).
MACOS_SYSTEM_RSCRIPT = "/Library/Frameworks/R.framework/Resources/bin/Rscript"


def is_windows(platform: str | None = None) -> bool:
    return (platform or sys.platform) == "win32"


def _home(platform: str, env: Mapping[str, str]) -> PurePath:
    if is_windows(platform):
        profile = env.get("USERPROFILE")
        return PureWindowsPath(profile) if profile else PureWindowsPath(Path.home())
    home = env.get("HOME")
    return PurePosixPath(home) if home else PurePosixPath(Path.home().as_posix())


def _windows_base(var: str, fallback: tuple[str, ...], env: Mapping[str, str]) -> PurePath:
    value = env.get(var)
    return PureWindowsPath(value) if value else _home("win32", env).joinpath(*fallback)


def config_dir(platform: str | None = None, env: Mapping[str, str] | None = None) -> PurePath:
    """Team profile folder."""
    platform, env = platform or sys.platform, os.environ if env is None else env
    if is_windows(platform):
        base = _windows_base("APPDATA", ("AppData", "Roaming"), env)
    else:
        base = _home(platform, env) / "Library" / "Application Support"
    return base / APP_NAME


def work_dir(platform: str | None = None, env: Mapping[str, str] | None = None) -> PurePath:
    """Autosave / recovery root (ADR-025)."""
    platform, env = platform or sys.platform, os.environ if env is None else env
    if is_windows(platform):
        base = _windows_base("LOCALAPPDATA", ("AppData", "Local"), env)
    else:
        base = _home(platform, env) / "Library" / "Application Support"
    return base / APP_NAME / "work"


def tmp_dir(platform: str | None = None, env: Mapping[str, str] | None = None) -> PurePath:
    """Job temp root (docs/13); cleaned at engine start."""
    platform, env = platform or sys.platform, os.environ if env is None else env
    if is_windows(platform):
        base = _windows_base("LOCALAPPDATA", ("AppData", "Local"), env)
    else:
        base = _home(platform, env) / "Library" / "Caches"
    return base / APP_NAME / "tmp"


def log_dir(platform: str | None = None, env: Mapping[str, str] | None = None) -> PurePath:
    """Logs of the installed app (ADR-027)."""
    platform, env = platform or sys.platform, os.environ if env is None else env
    if is_windows(platform):
        return _windows_base("APPDATA", ("AppData", "Roaming"), env) / APP_NAME / "logs"
    return _home(platform, env) / "Library" / "Logs" / APP_NAME


def dev_rscript(platform: str | None = None) -> Path:
    """Rscript for development when SEMATRIX_RSCRIPT is not set.

    Windows: the R inside the repo (r/R-4.4.3, git-ignored). macOS: a portable R built by
    scripts/mac/build-r-portable.sh into r/R-4.4.3, else the CRAN install in /Library/Frameworks.
    """
    platform = platform or sys.platform
    if is_windows(platform):
        return REPO_ROOT / "r" / f"R-{R_VERSION}" / "bin" / "x64" / "Rscript.exe"
    portable = REPO_ROOT / "r" / f"R-{R_VERSION}" / "bin" / "Rscript"
    return portable if portable.exists() else Path(MACOS_SYSTEM_RSCRIPT)


def installer_extension(platform: str | None = None) -> str:
    """File type of the installer the update check may start (M5, docs/22)."""
    return ".exe" if is_windows(platform) else ".dmg"


def update_platform_key(platform: str | None = None, machine: str | None = None) -> str:
    """Key of this build in latest.json `files`: win-x64, mac-arm64 or mac-x64."""
    if is_windows(platform):
        return "win-x64"
    import platform as _platform

    arch = (machine or _platform.machine()).lower()
    return "mac-arm64" if arch in ("arm64", "aarch64") else "mac-x64"


def child_popen_kwargs(platform: str | None = None) -> dict[str, Any]:
    """Popen options for the R worker so that `kill_tree` reaches it and its PSOCK nodes.

    Windows: no console window; taskkill /T walks the tree. POSIX: a new session makes R the
    leader of its own process group, and PSOCK nodes started by R join that group.
    """
    if is_windows(platform):
        return {"creationflags": getattr(subprocess, "CREATE_NO_WINDOW", 0)}
    return {"start_new_session": True}


def _is_utf8_locale(name: str) -> bool:
    return "utf8" in name.lower().replace("-", "")


def child_env(
    platform: str | None = None, env: Mapping[str, str] | None = None
) -> dict[str, str] | None:
    """Environment for the R worker; None means inherit (Windows: R 4.4 is UTF-8 already).

    POSIX: Finder/LaunchServices start a GUI app without LANG, so R and its PSOCK nodes would run
    in the C locale, where `source(encoding = "UTF-8")` stops at the first non-ASCII byte and paths
    with non-ASCII user names fail (docs/22 sec 6). If the effective LC_CTYPE (LC_ALL, then
    LC_CTYPE, then LANG) is not UTF-8, set LC_CTYPE=UTF-8 and drop a non-UTF-8 LC_ALL, which
    would override it. Other categories are untouched (R keeps LC_NUMERIC at C itself).
    """
    if is_windows(platform):
        return None
    out = dict(os.environ if env is None else env)
    effective = out.get("LC_ALL") or out.get("LC_CTYPE") or out.get("LANG") or ""
    if not _is_utf8_locale(effective):
        out.pop("LC_ALL", None)
        out["LC_CTYPE"] = "UTF-8"
    return out


def kill_tree(proc: subprocess.Popen[bytes]) -> None:
    """Kill a child started with `child_popen_kwargs` together with its descendants."""
    if is_windows():
        subprocess.run(
            ["taskkill", "/PID", str(proc.pid), "/T", "/F"], capture_output=True, check=False
        )
        return
    killpg = getattr(os, "killpg", None)
    sigkill = getattr(signal, "SIGKILL", signal.SIGTERM)
    try:
        if killpg is None:
            raise ProcessLookupError
        killpg(proc.pid, sigkill)
    except (ProcessLookupError, PermissionError):
        proc.kill()
