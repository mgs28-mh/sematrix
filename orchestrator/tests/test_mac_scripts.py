"""scripts/mac/relocate_macho.py: which files it treats as Mach-O (ADR-061, docs/22 M3).

The header check is pure Python, so it is tested on every OS; the rewrite itself needs macOS.
"""

from __future__ import annotations

import importlib.util
from pathlib import Path
from types import ModuleType

import pytest

SCRIPT = Path(__file__).resolve().parents[2] / "scripts" / "mac" / "relocate_macho.py"


@pytest.fixture(scope="module")
def relocate() -> ModuleType:
    spec = importlib.util.spec_from_file_location("relocate_macho", SCRIPT)
    assert spec and spec.loader
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def thin(filetype: int) -> bytes:
    """Little-endian 64-bit Mach-O header: magic, cputype, cpusubtype, filetype."""
    return b"\xcf\xfa\xed\xfe" + (0x0100000C).to_bytes(4, "little") + bytes(4) + (
        filetype.to_bytes(4, "little")
    )


def test_dylib_and_executable_are_macho(relocate: ModuleType) -> None:
    assert relocate.is_macho_header(thin(0x6))  # MH_DYLIB
    assert relocate.is_macho_header(thin(0x2))  # MH_EXECUTE
    assert relocate.is_macho_header(thin(0x8))  # MH_BUNDLE (package .so)


def test_dsym_companion_is_skipped(relocate: ModuleType) -> None:
    # CI arm64: install_name_tool failed on lib/libRblas.vecLib.dylib.dSYM/.../DWARF/...
    assert not relocate.is_macho_header(thin(0xA))


def test_universal_binary_versus_java_class(relocate: ModuleType) -> None:
    # CI x64: share/java/getsp.class starts with CAFEBABE like a universal binary.
    universal = b"\xca\xfe\xba\xbe" + (2).to_bytes(4, "big") + bytes(8)
    java_class = b"\xca\xfe\xba\xbe" + (0).to_bytes(2, "big") + (52).to_bytes(2, "big") + bytes(8)
    assert relocate.is_macho_header(universal)
    assert not relocate.is_macho_header(java_class)


def test_other_files_are_not_macho(relocate: ModuleType) -> None:
    assert not relocate.is_macho_header(b"#!/bin/sh\nexec R\n")
    assert not relocate.is_macho_header(b"")
    assert not relocate.is_macho_header(b"\xcf\xfa\xed\xfe")  # truncated


def test_files_inside_dsym_folders_are_skipped(relocate: ModuleType, tmp_path: Path) -> None:
    dwarf = tmp_path / "lib" / "libR.dylib.dSYM" / "Contents" / "Resources" / "DWARF"
    dwarf.mkdir(parents=True)
    (dwarf / "libR.dylib").write_bytes(thin(0x6))
    (tmp_path / "lib" / "libR.dylib").write_bytes(thin(0x6))
    assert relocate.macho_files(tmp_path) == [tmp_path / "lib" / "libR.dylib"]


def test_dependencies_of_universal_file_skip_arch_headers(
    relocate: ModuleType, monkeypatch: pytest.MonkeyPatch
) -> None:
    # CI arm64: "lib/libomp.dylib (architecture arm64):" was read as a dependency.
    lib = "/r/lib/libomp.dylib"
    outputs = {
        "-L": (
            f"{lib} (architecture x86_64):\n"
            "\t/opt/R/x86_64/lib/libomp.dylib (compatibility version 5.0.0)\n"
            "\t/usr/lib/libSystem.B.dylib (compatibility version 1.0.0, current version 1.0.0)\n"
            f"{lib} (architecture arm64):\n"
            "\t/opt/R/arm64/lib/libomp.dylib (compatibility version 5.0.0)\n"
            "\t/usr/lib/libSystem.B.dylib (compatibility version 1.0.0, current version 1.0.0)\n"
        ),
        "-D": f"{lib} (architecture x86_64):\n/opt/R/x86_64/lib/libomp.dylib\n",
    }
    monkeypatch.setattr(relocate, "run", lambda *args: outputs[args[1]])
    assert relocate.dependencies(Path(lib)) == [
        "/usr/lib/libSystem.B.dylib",
        "/opt/R/arm64/lib/libomp.dylib",
        "/usr/lib/libSystem.B.dylib",
    ]
