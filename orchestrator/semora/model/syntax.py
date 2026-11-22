"""Two-way translation between ModelSpec and lavaan syntax (ADR-019)."""

from __future__ import annotations

import re
from typing import TYPE_CHECKING

from semora.errors import ModelError
from semora.model.spec import Construct, ModelSpec, Path

if TYPE_CHECKING:
    from semora.jobs.rworker_client import RWorker

_LINE_RE = re.compile(r"^(?P<lhs>[A-Za-z_][A-Za-z0-9_.]*)\s*(?P<op>=~|~)\s*(?P<rhs>.+)$")
_IDENT_RE = re.compile(r"^[A-Za-z_][A-Za-z0-9_.]*$")


def to_lavaan_syntax(spec: ModelSpec) -> str:
    """Render a ModelSpec into human-readable lavaan syntax."""
    lines: list[str] = []
    for c in spec.constructs:
        if c.higher_order is not None:
            lines.append(f"{c.id} =~ {' + '.join(c.higher_order.children)}")
        else:
            lines.append(f"{c.id} =~ {' + '.join(c.indicators)}")
    by_to: dict[str, list[str]] = {}
    for p in spec.paths:
        by_to.setdefault(p.target, []).append(p.source)
    for target, sources in by_to.items():
        lines.append(f"{target} ~ {' + '.join(sources)}")
    for cov in spec.covariances:
        lines.append(f"{cov.a} ~~ {cov.b}")
    return "\n".join(lines)


def from_lavaan_syntax(text: str) -> ModelSpec:
    """Parse safe subset of lavaan syntax (`=~`, `~`) into a ModelSpec (paradigm='cb')."""
    constructs_map: dict[str, list[str]] = {}
    paths: list[Path] = []
    for raw_line in text.replace(";", "\n").splitlines():
        line = raw_line.split("#", 1)[0].strip()
        if not line:
            continue
        if "~~" in line or ":=" in line:
            raise ModelError("MODEL_SYNTAX_UNSUPPORTED", f"Unsupported lavaan operator in: {line}")
        m = _LINE_RE.match(line)
        if not m:
            raise ModelError("MODEL_SYNTAX_INVALID", f"Unrecognized lavaan line: {line}")
        lhs, op, rhs = m.group("lhs"), m.group("op"), m.group("rhs")
        terms: list[str] = []
        for part in rhs.split("+"):
            item = part.strip()
            if not item:
                continue
            if "*" in item:
                raise ModelError(
                    "MODEL_SYNTAX_UNSUPPORTED",
                    f"Fixed values and parameter labels are not supported: {item}",
                )
            if item in ("0", "1") or item[0].isdigit():
                raise ModelError(
                    "MODEL_SYNTAX_UNSUPPORTED",
                    f"Intercepts and numeric terms are not supported: {item}",
                )
            if not _IDENT_RE.match(item):
                raise ModelError("MODEL_SYNTAX_INVALID", f"Invalid lavaan term: {item}")
            terms.append(item)
        if op == "=~":
            constructs_map.setdefault(lhs, []).extend(terms)
        elif op == "~":
            for src in terms:
                paths.append(Path(source=src, target=lhs))

    path_nodes = {p.source for p in paths} | {p.target for p in paths}
    for cid, inds in constructs_map.items():
        for ind in inds:
            if ind in constructs_map or ind in path_nodes:
                raise ModelError(
                    "MODEL_SYNTAX_UNSUPPORTED",
                    f"Second-order factors are not supported ({cid} =~ {ind})",
                )

    constructs = tuple(
        Construct(
            id=cid,
            indicators=tuple(dict.fromkeys(inds)),
            mode="single_item" if len(inds) == 1 else "reflective",
        )
        for cid, inds in constructs_map.items()
    )
    return ModelSpec(constructs=constructs, paths=tuple(paths), paradigm="cb")


def parse_lavaan_via_r(worker: RWorker, text: str) -> ModelSpec:
    """Parse lavaan syntax using `lavaan::lavParseModelString` in R (ADR-019, W4.7)."""
    raw = worker.request("cb_parse_syntax", {"syntax": text})
    return ModelSpec.from_dict(raw["meta"]["model"])
