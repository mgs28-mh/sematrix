"""Two-way translation between ModelSpec and lavaan syntax (ADR-019)."""

from __future__ import annotations

import re

from semora.errors import ModelError
from semora.model.spec import Construct, ModelSpec, Path

_LINE_RE = re.compile(r"^(?P<lhs>[A-Za-z_][A-Za-z0-9_.]*)\s*(?P<op>=~|~)\s*(?P<rhs>.+)$")
_LABEL_RE = re.compile(r"^[A-Za-z0-9_.]+\*(.+)$")


def to_lavaan_syntax(spec: ModelSpec) -> str:
    """Render a ModelSpec into human-readable lavaan syntax."""
    lines: list[str] = []
    for c in spec.constructs:
        lines.append(f"{c.id} =~ {' + '.join(c.indicators)}")
    by_to: dict[str, list[str]] = {}
    for p in spec.paths:
        by_to.setdefault(p.target, []).append(p.source)
    for target, sources in by_to.items():
        lines.append(f"{target} ~ {' + '.join(sources)}")
    return "\n".join(lines)


def from_lavaan_syntax(text: str) -> ModelSpec:
    """Parse safe subset of lavaan syntax (`=~`, `~`) into a ModelSpec (paradigm='cb')."""
    constructs_map: dict[str, list[str]] = {}
    paths: list[Path] = []
    for raw_line in text.replace(";", "\n").splitlines():
        line = raw_line.split("#", 1)[0].strip()
        if not line or "~~" in line or ":=" in line:
            continue
        m = _LINE_RE.match(line)
        if not m:
            raise ModelError("MODEL_SYNTAX_INVALID", f"Unrecognized lavaan line: {line}")
        lhs, op, rhs = m.group("lhs"), m.group("op"), m.group("rhs")
        terms: list[str] = []
        for part in rhs.split("+"):
            item = part.strip()
            lm = _LABEL_RE.match(item)
            if lm:
                item = lm.group(1).strip()
            if item:
                terms.append(item)
        if op == "=~":
            constructs_map.setdefault(lhs, []).extend(terms)
        elif op == "~":
            for src in terms:
                paths.append(Path(source=src, target=lhs))

    constructs = tuple(
        Construct(
            id=cid,
            indicators=tuple(dict.fromkeys(inds)),
            mode="single_item" if len(inds) == 1 else "reflective",
        )
        for cid, inds in constructs_map.items()
    )
    return ModelSpec(constructs=constructs, paths=tuple(paths), paradigm="cb")
