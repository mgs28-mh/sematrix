"""Make a copied R.framework `Resources` folder relocatable (ADR-061, docs/22 M3). macOS only.

Usage:
    python3 scripts/mac/relocate_macho.py <r_home>            # rewrite, then verify
    python3 scripts/mac/relocate_macho.py <r_home> --verify   # only verify

CRAN's R for macOS links every Mach-O file (bin/exec/R, lib/*.dylib, modules/*.so, package
libs/*.so) by absolute path to /Library/Frameworks/R.framework/Versions/<v>-<arch>/Resources/...,
and packages built from source may link to /opt/gfortran/lib. Each such reference becomes
`@loader_path/<relative path>` to the same file inside <r_home>; a library known only by name is
looked up in <r_home>/lib. LC_RPATH entries that point outside the system are removed.

Verify fails when any Mach-O file still references a path outside <r_home>, /usr/lib or /System.
Code signatures are invalid after the rewrite; scripts/mac/build-r-portable.sh signs afterwards.
Standard library only.
"""

from __future__ import annotations

import os
import re
import subprocess
import sys
from pathlib import Path
from typing import Literal

THIN: dict[bytes, Literal["little", "big"]] = {  # 64-bit Mach-O
    b"\xcf\xfa\xed\xfe": "little",
    b"\xfe\xed\xfa\xcf": "big",
}
FAT = b"\xca\xfe\xba\xbe"  # universal; Java .class files start with the same 4 bytes
MH_DSYM = 0xA  # debug-symbol companion (*.dSYM): install_name_tool cannot rewrite it
SYSTEM = ("/usr/lib/", "/System/")
FRAMEWORK = re.compile(r"/R\.framework/(?:Versions/[^/]+/)?Resources/(.+)$")


def is_macho_header(head: bytes) -> bool:
    """A loadable Mach-O file from its first 16 bytes.

    Universal and Java class files share the magic 0xCAFEBABE; the next big-endian word is the
    architecture count of a universal file (small) and the class file version of a Java file
    (major version >= 45), the same test `file(1)` uses. dSYM files are skipped.
    """
    magic = head[:4]
    if magic == FAT:
        return len(head) >= 8 and 0 < int.from_bytes(head[4:8], "big") < 20
    order = THIN.get(magic)
    if order is None or len(head) < 16:
        return False
    return int.from_bytes(head[12:16], order) != MH_DSYM


def is_macho(path: Path) -> bool:
    if path.is_symlink() or not path.is_file():
        return False
    if any(part.endswith(".dSYM") for part in path.parts):
        return False
    try:
        with path.open("rb") as fh:
            return is_macho_header(fh.read(16))
    except OSError:
        return False


def macho_files(root: Path) -> list[Path]:
    return sorted(p for p in root.rglob("*") if is_macho(p))


def run(*args: str) -> str:
    return subprocess.run(args, check=True, capture_output=True, text=True).stdout


def dependencies(path: Path) -> list[str]:
    """Load commands of `path` (otool -L), without its own install name.

    Dependency lines are indented; the unindented lines are file headers, one per architecture
    for a universal file (`<path> (architecture arm64):`).
    """
    lines = run("otool", "-L", str(path)).splitlines()
    deps = [
        line.strip().split(" (compatibility")[0]
        for line in lines
        if line[:1].isspace() and line.strip()
    ]
    own = own_id(path)
    return [d for d in deps if d != own]


def own_id(path: Path) -> str | None:
    out = run("otool", "-D", str(path)).splitlines()
    return out[1].strip() if len(out) > 1 else None


def rpaths(path: Path) -> list[str]:
    found: list[str] = []
    lines = run("otool", "-l", str(path)).splitlines()
    for i, line in enumerate(lines):
        if line.strip() == "cmd LC_RPATH":
            for follow in lines[i + 1 : i + 4]:
                follow = follow.strip()
                if follow.startswith("path "):
                    found.append(follow[5:].split(" (offset")[0])
    return found


def is_external(dep: str) -> bool:
    return not dep.startswith(SYSTEM) and not dep.startswith("@")


def target_for(dep: str, r_home: Path) -> Path | None:
    match = FRAMEWORK.search(dep)
    if match:
        candidate = r_home / match.group(1)
        if candidate.exists():
            return candidate
    by_name = r_home / "lib" / Path(dep).name
    return by_name if by_name.exists() else None


def relocate(r_home: Path) -> list[str]:
    problems: list[str] = []
    for path in macho_files(r_home):
        args: list[str] = []
        for dep in dependencies(path):
            if not is_external(dep):
                continue
            target = target_for(dep, r_home)
            if target is None:
                problems.append(f"{path.relative_to(r_home)}: no copy of {dep} inside {r_home}")
                continue
            rel = os.path.relpath(target, path.parent)
            args += ["-change", dep, f"@loader_path/{rel}"]
        own = own_id(path)
        if own and is_external(own):
            args += ["-id", f"@rpath/{path.name}"]
        for rp in rpaths(path):
            if is_external(rp):
                args += ["-delete_rpath", rp]
        if args:
            subprocess.run(["install_name_tool", *args, str(path)], check=True, capture_output=True)
    return problems


def verify(r_home: Path) -> list[str]:
    problems = []
    for path in macho_files(r_home):
        for dep in dependencies(path):
            if is_external(dep):
                problems.append(f"{path.relative_to(r_home)} -> {dep}")
        for rp in rpaths(path):
            if is_external(rp):
                problems.append(f"{path.relative_to(r_home)} rpath {rp}")
    return problems


def main(argv: list[str]) -> int:
    if len(argv) < 2 or sys.platform != "darwin":
        print(__doc__, file=sys.stderr)
        return 2
    r_home = Path(argv[1]).resolve()
    if "--verify" not in argv:
        problems = relocate(r_home)
        if problems:
            print("\n".join(problems), file=sys.stderr)
            return 1
    left = verify(r_home)
    if left:
        print("absolute references left:\n  " + "\n  ".join(left), file=sys.stderr)
        return 1
    print(f"relocatable: {len(macho_files(r_home))} Mach-O files under {r_home}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv))
