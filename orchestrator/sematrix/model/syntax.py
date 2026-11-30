"""Two-way translation between ModelSpec and lavaan syntax (ADR-019, ADR-053, ADR-055)."""

from __future__ import annotations

import re
from dataclasses import replace
from typing import TYPE_CHECKING

from sematrix.errors import ModelError, RWorkerError
from sematrix.model.spec import Construct, Covariance, HigherOrder, ModelSpec, Path
from sematrix.model.validate import validate_cb

if TYPE_CHECKING:
    from sematrix.jobs.rworker_client import RWorker

_NAME = re.compile(r"[^\W\d][\w.]*")
_TOKEN = re.compile(r"(?<![\w.])[^\W\d][\w.]*")
_COMMENT = re.compile(r"[#!][^\n]*")
_SAFE = re.compile(r"\bv\d{4,}\b")
_BLOCK_WORDS = ("group", "level", "block")


def to_lavaan_syntax(spec: ModelSpec) -> str:
    """Render a ModelSpec into lavaan syntax. What cannot be written faithfully is refused."""
    if spec.moderations:
        raise ModelError(
            "MODEL_SYNTAX_UNSUPPORTED",
            "a latent interaction needs product indicators, which lavaan syntax cannot create",
        )
    for name in [*(c.id for c in spec.constructs), *spec.indicator_names()]:
        if not _NAME.fullmatch(name):
            raise ModelError("MODEL_SYNTAX_NAME", f"lavaan syntax cannot hold this name: {name}")
    lines: list[str] = []
    for c in spec.constructs:
        members = c.higher_order.children if c.higher_order is not None else c.indicators
        lines.append(f"{c.id} =~ {' + '.join(members)}")
    by_to: dict[str, list[str]] = {}
    for p in spec.paths:
        by_to.setdefault(p.target, []).append(p.source)
    for target, sources in by_to.items():
        lines.append(f"{target} ~ {' + '.join(sources)}")
    for cov in spec.covariances:
        lines.append(f"{cov.a} ~~ {cov.b}")
    return "\n".join(lines)


def hide_names(text: str) -> tuple[str, dict[str, str]]:
    """The syntax under safe ids (ADR-016) and the way back: safe id -> name.

    Comments are dropped. Left as they are: `NA`, function names such as start( and the words of
    a block header (`group: 1`), which are lavaan's own.
    """
    code = _COMMENT.sub("", text.replace("\r\n", "\n"))
    safe: dict[str, str] = {}

    def hide(match: re.Match[str]) -> str:
        token = match.group()
        rest = code[match.end() :].lstrip(" \t")
        if token == "NA" or rest.startswith("("):
            return token
        if token in _BLOCK_WORDS and rest.startswith(":") and not rest.startswith(":="):
            return token
        return safe.setdefault(token, f"v{len(safe) + 1:04d}")

    hidden = _TOKEN.sub(hide, code)
    return hidden, {sid: name for name, sid in safe.items()}


def parse_lavaan_via_r(worker: RWorker, text: str) -> ModelSpec:
    """Parse lavaan syntax with `lavaan::lavParseModelString`; R sees safe ids only."""
    if not text.strip():
        raise ModelError("MODEL_SYNTAX_INVALID", "lavaan syntax is empty")
    hidden, names = hide_names(text)
    try:
        raw = worker.request("cb_parse_syntax", {"syntax": hidden})
    except RWorkerError as exc:
        if not exc.code.startswith("MODEL_"):
            raise
        message = _SAFE.sub(lambda m: names.get(m.group(), m.group()), exc.message)
        raise ModelError(exc.code, message) from exc
    parsed = ModelSpec.from_dict(raw["meta"]["model"])

    def name(safe_id: str) -> str:
        return names[safe_id]

    def construct(c: Construct) -> Construct:
        higher = c.higher_order
        return replace(
            c,
            id=name(c.id),
            indicators=tuple(map(name, c.indicators)),
            higher_order=HigherOrder(tuple(map(name, higher.children))) if higher else None,
        )

    spec = replace(
        parsed,
        constructs=tuple(map(construct, parsed.constructs)),
        paths=tuple(Path(name(p.source), name(p.target)) for p in parsed.paths),
        covariances=tuple(Covariance(name(v.a), name(v.b)) for v in parsed.covariances),
    )
    validate_cb(spec)
    return spec
