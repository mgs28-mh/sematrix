"""Per-OS folders, R worker process handling and per-platform updates (ADR-061, docs/22 M1/M5)."""

from __future__ import annotations

import hashlib
import json
import subprocess
import sys
from collections.abc import Callable
from pathlib import Path, PurePosixPath, PureWindowsPath

import pytest

from sematrix import sysdirs
from sematrix.update_check import check_shared_update

WIN_ENV = {
    "APPDATA": r"C:\Users\Budi Santoso\AppData\Roaming",
    "LOCALAPPDATA": r"C:\Users\Budi Santoso\AppData\Local",
    "USERPROFILE": r"C:\Users\Budi Santoso",
}
MAC_ENV = {"HOME": "/Users/Budi Santoso"}


def test_windows_folders_are_unchanged() -> None:
    """The same folders as before ADR-061 (docs/13), so installed 0.2.x data is found."""
    assert sysdirs.config_dir("win32", WIN_ENV) == PureWindowsPath(WIN_ENV["APPDATA"], "SEMatrix")
    assert sysdirs.work_dir("win32", WIN_ENV) == PureWindowsPath(
        WIN_ENV["LOCALAPPDATA"], "SEMatrix", "work"
    )
    assert sysdirs.tmp_dir("win32", WIN_ENV) == PureWindowsPath(
        WIN_ENV["LOCALAPPDATA"], "SEMatrix", "tmp"
    )
    assert sysdirs.log_dir("win32", WIN_ENV) == PureWindowsPath(
        WIN_ENV["APPDATA"], "SEMatrix", "logs"
    )


def test_windows_folders_without_appdata_fall_back_to_the_profile() -> None:
    env = {"USERPROFILE": WIN_ENV["USERPROFILE"]}
    assert sysdirs.config_dir("win32", env) == PureWindowsPath(
        WIN_ENV["USERPROFILE"], "AppData", "Roaming", "SEMatrix"
    )
    assert sysdirs.tmp_dir("win32", env) == PureWindowsPath(
        WIN_ENV["USERPROFILE"], "AppData", "Local", "SEMatrix", "tmp"
    )


def test_macos_folders_follow_the_library_layout() -> None:
    home = PurePosixPath(MAC_ENV["HOME"])
    support = home / "Library" / "Application Support" / "SEMatrix"
    assert sysdirs.config_dir("darwin", MAC_ENV) == support
    assert sysdirs.work_dir("darwin", MAC_ENV) == support / "work"
    assert sysdirs.tmp_dir("darwin", MAC_ENV) == home / "Library" / "Caches" / "SEMatrix" / "tmp"
    assert sysdirs.log_dir("darwin", MAC_ENV) == home / "Library" / "Logs" / "SEMatrix"


def test_dev_rscript_per_platform() -> None:
    win = sysdirs.dev_rscript("win32")
    assert win.parts[-4:] == ("R-4.4.3", "bin", "x64", "Rscript.exe")
    mac = sysdirs.dev_rscript("darwin")
    assert mac.name == "Rscript" and "x64" not in mac.parts


@pytest.mark.parametrize(
    ("platform", "machine", "key", "ext"),
    [
        ("win32", "AMD64", "win-x64", ".exe"),
        ("darwin", "arm64", "mac-arm64", ".dmg"),
        ("darwin", "x86_64", "mac-x64", ".dmg"),
    ],
)
def test_update_key_and_installer_type(platform: str, machine: str, key: str, ext: str) -> None:
    assert sysdirs.update_platform_key(platform, machine) == key
    assert sysdirs.installer_extension(platform) == ext


def test_child_options_put_r_in_its_own_group_on_posix() -> None:
    assert sysdirs.child_popen_kwargs("darwin") == {"start_new_session": True}
    assert "creationflags" in sysdirs.child_popen_kwargs("win32")


def test_child_env_inherits_on_windows() -> None:
    assert sysdirs.child_env("win32", {"LC_ALL": "C"}) is None


@pytest.mark.parametrize(
    ("env", "expected"),
    [
        # Finder/LaunchServices launch: no locale variables at all.
        ({"HOME": "/Users/x"}, {"HOME": "/Users/x", "LC_CTYPE": "UTF-8"}),
        ({"LANG": "C"}, {"LANG": "C", "LC_CTYPE": "UTF-8"}),
        ({"LC_ALL": "C", "LANG": "en_US.UTF-8"}, {"LANG": "en_US.UTF-8", "LC_CTYPE": "UTF-8"}),
        ({"LC_ALL": "", "LC_CTYPE": "POSIX"}, {"LC_CTYPE": "UTF-8"}),
        # Already UTF-8 (terminal launch): left as it is.
        ({"LANG": "en_US.UTF-8"}, {"LANG": "en_US.UTF-8"}),
        ({"LC_CTYPE": "UTF-8"}, {"LC_CTYPE": "UTF-8"}),
        ({"LC_ALL": "id_ID.utf8"}, {"LC_ALL": "id_ID.utf8"}),
    ],
)
def test_child_env_forces_utf8_ctype(env: dict[str, str], expected: dict[str, str]) -> None:
    before = dict(env)
    assert sysdirs.child_env("darwin", env) == expected
    assert env == before  # the caller's mapping is not changed


def test_kill_tree_stops_the_child_and_its_children() -> None:
    """A child that started a grandchild: both are gone afterwards (taskkill /T or killpg)."""
    script = (
        "import subprocess, sys, time\n"
        "g = subprocess.Popen([sys.executable, '-c', 'import time; time.sleep(60)'])\n"
        "print(g.pid, flush=True)\n"
        "time.sleep(60)\n"
    )
    proc = subprocess.Popen(
        [sys.executable, "-c", script], stdout=subprocess.PIPE, **sysdirs.child_popen_kwargs()
    )
    assert proc.stdout is not None
    grandchild = int(proc.stdout.readline())
    sysdirs.kill_tree(proc)
    proc.wait(timeout=10)
    assert not _alive(grandchild)


def _alive(pid: int) -> bool:
    if sys.platform == "win32":
        out = subprocess.run(
            ["tasklist", "/FI", f"PID eq {pid}", "/NH"], capture_output=True, text=True, check=False
        ).stdout
        return str(pid) in out
    import os
    import time

    for _ in range(50):  # killpg is asynchronous; the zombie is reaped by init
        try:
            os.kill(pid, 0)
        except ProcessLookupError:
            return False
        time.sleep(0.1)
    return True


def _multi_release(folder: Path) -> Path:
    folder.mkdir()
    files = {}
    for key, name in [
        ("win-x64", "SEMatrix-Setup-9.9.9.exe"),
        ("mac-arm64", "SEMatrix-9.9.9-arm64.dmg"),
        ("mac-x64", "SEMatrix-9.9.9-x64.dmg"),
    ]:
        (folder / name).write_bytes(key.encode())
        files[key] = {"file": name, "sha256": hashlib.sha256(key.encode()).hexdigest()}
    (folder / "latest.json").write_text(
        json.dumps({"version": "9.9.9", "files": files}), encoding="utf-8"
    )
    return folder / "latest.json"


@pytest.mark.parametrize("key", ["win-x64", "mac-arm64", "mac-x64"])
def test_each_build_picks_its_own_installer(
    tmp_path: Path, update_platform: Callable[[str], None], key: str
) -> None:
    update_platform(key)
    found = check_shared_update("0.2.0", _multi_release(tmp_path / "rilis"))
    assert found["installable"] is True
    assert found["installer"].endswith(".exe" if key == "win-x64" else f"{key[4:]}.dmg")


def test_a_mac_never_starts_an_exe(tmp_path: Path, update_platform: Callable[[str], None]) -> None:
    """The older manifest (0.2.x) names the Windows installer only."""
    update_platform("mac-arm64")
    folder = tmp_path / "rilis"
    folder.mkdir()
    (folder / "SEMatrix-Setup-9.9.9.exe").write_bytes(b"x")
    manifest = folder / "latest.json"
    manifest.write_text(
        json.dumps(
            {
                "version": "9.9.9",
                "file": "SEMatrix-Setup-9.9.9.exe",
                "sha256": hashlib.sha256(b"x").hexdigest(),
            }
        ),
        encoding="utf-8",
    )
    found = check_shared_update("0.2.0", manifest)
    assert not found["installable"] and not found["available"]
    assert found["problem"] == "no_installer_for_platform"


def test_release_without_this_architecture_is_said(
    tmp_path: Path, update_platform: Callable[[str], None]
) -> None:
    update_platform("mac-x64")
    manifest = _multi_release(tmp_path / "rilis")
    payload = json.loads(manifest.read_text(encoding="utf-8"))
    del payload["files"]["mac-x64"]
    manifest.write_text(json.dumps(payload), encoding="utf-8")
    assert check_shared_update("0.2.0", manifest)["problem"] == "no_installer_for_platform"


def test_a_dmg_name_is_refused_on_windows(
    tmp_path: Path, update_platform: Callable[[str], None]
) -> None:
    update_platform("win-x64")
    manifest = _multi_release(tmp_path / "rilis")
    payload = json.loads(manifest.read_text(encoding="utf-8"))
    payload["files"]["win-x64"]["file"] = "SEMatrix-9.9.9-arm64.dmg"
    manifest.write_text(json.dumps(payload), encoding="utf-8")
    assert not check_shared_update("0.2.0", manifest)["installable"]


def _write_latest() -> object:
    import importlib.util

    path = Path(__file__).resolve().parents[2] / "scripts" / "write-latest.py"
    spec = importlib.util.spec_from_file_location("write_latest", path)
    assert spec and spec.loader
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def test_builds_of_one_version_are_merged_into_one_manifest(
    tmp_path: Path, update_platform: Callable[[str], None]
) -> None:
    """Windows and the two Macs are built apart; latest.json ends up naming all three."""
    merge = _write_latest().merge  # type: ignore[attr-defined]
    manifest = merge(None, "9.9.9", "mac-arm64", "SEMatrix-9.9.9-arm64.dmg", "a" * 64)
    assert "file" not in manifest  # no Windows installer yet: 0.2.x must not see one
    manifest = merge(manifest, "9.9.9", "win-x64", "SEMatrix-Setup-9.9.9.exe", "b" * 64)
    manifest = merge(manifest, "9.9.9", "mac-x64", "SEMatrix-9.9.9-x64.dmg", "c" * 64)
    assert list(manifest["files"]) == ["win-x64", "mac-arm64", "mac-x64"]
    assert manifest["file"] == "SEMatrix-Setup-9.9.9.exe" and manifest["sha256"] == "b" * 64

    newer = merge(manifest, "10.0.0", "win-x64", "SEMatrix-Setup-10.0.0.exe", "d" * 64)
    assert list(newer["files"]) == ["win-x64"]  # another version starts over

    # What 0.2.x reads (top level) and what a Mac reads (files) from the same file.
    folder = tmp_path / "rilis"
    folder.mkdir()
    builds = [("win-x64", "SEMatrix-Setup-9.9.9.exe"), ("mac-x64", "SEMatrix-9.9.9-x64.dmg")]
    for key, name in builds:
        (folder / name).write_bytes(key.encode())
        manifest = merge(manifest, "9.9.9", key, name, hashlib.sha256(key.encode()).hexdigest())
    (folder / "latest.json").write_text(json.dumps(manifest), encoding="utf-8")
    old_reader = {k: v for k, v in manifest.items() if k != "files"}
    (folder / "old.json").write_text(json.dumps(old_reader), encoding="utf-8")
    update_platform("win-x64")
    assert check_shared_update("0.2.0", folder / "old.json")["installable"]
    update_platform("mac-x64")
    assert check_shared_update("0.2.0", folder / "latest.json")["installable"]


def test_unknown_platform_is_refused() -> None:
    with pytest.raises(ValueError):
        _write_latest().merge(None, "1.0.0", "linux-x64", "x", "0")  # type: ignore[attr-defined]
