"""Two-way translation between ModelSpec and LISREL SIMPLIS syntax (ADR-058).

SIMPLIS writes a model with `=` and spaces instead of lavaan's `=~`, `~`, and `+`:

    Latent Variables  RC SK NB RD
    Relationships
    RD1-RD4 = RD        indicators = construct (measurement)
    SK = RD RC          construct = its causes (structural)
    Paths
    RD -> RC SK         cause -> effects
    Let the errors of RD1 and RD2 correlate

A latent variable without indicators whose arrows all point at latent variables is read as a
higher-order construct with those as its dimensions; SIMPLIS cannot tell a dimension from an
outcome of it, so a path from a higher-order construct is drawn on the canvas instead.

Only the model is read. Data, sample size, options, and output lines are skipped: the data are
the open dataset, and the settings are those of the Hitung dialog. A model a drawing cannot hold
(fixed values, cross-loadings, equality constraints) is refused, as for lavaan syntax (ADR-053).
Text translation only: nothing is estimated here.
"""

from __future__ import annotations

import re
from collections.abc import Sequence

from sematrix.errors import ModelError
from sematrix.model.spec import ModelSpec
from sematrix.model.validate import validate_cb

_NAME = re.compile(r"[^\W\d][\w.]*")
_RANGE = re.compile(r"(?P<a>[^\W\d][\w.]*?)(?P<n>\d+)-(?P<b>[^\W\d][\w.]*?)(?P<m>\d+)")
_COVARY = re.compile(
    r"(?:let|set)\s+(?:the\s+)?errors?\s+(?:of\s+|between\s+)?(.+?)\s+and\s+(.+?)"
    r"\s+(?:correlate|covary|free)",
    re.IGNORECASE,
)
# Lines of a SIMPLIS file that describe data, options, or output: not the model.
_SKIPPED = re.compile(
    r"(title|observed\s+variables|labels|raw\s+data|covariance\s+matrix|correlation\s+matrix|"
    r"means|standard\s+deviations|asymptotic|sample\s+size|options|lisrel\s+output|"
    r"method\s+of\s+estimation|number\s+of\s+decimals|iterations|admissibility|"
    r"wide\s+print|print\s+residuals|path\s+diagram|end\s+of\s+problem|missing\s+value|"
    r"group\b|da\b|ra\b|ou\b)",
    re.IGNORECASE,
)
_SECTION = re.compile(r"(relationships|relations|equations|paths)\s*:?\s*$", re.IGNORECASE)
_LATENT = re.compile(r"latent\s+variables?\s*:?\s*(.*)$", re.IGNORECASE)


def looks_like_simplis(text: str) -> bool:
    """lavaan syntax always has `~` (=~, ~, ~~); SIMPLIS never does."""
    code = re.sub(r"[#!][^\n]*", "", text)
    return "~" not in code and ("=" in code or "->" in code)


def _names(part: str, columns: Sequence[str]) -> list[str]:
    """Names of one side of a relation. `RD1-RD4` is a range: the columns from RD1 to RD4 in the
    order of the dataset, as LISREL reads it; without a dataset, the numbers RD1, RD2, ..., RD4."""
    out: list[str] = []
    for token in part.split():
        if "*" in token:
            raise ModelError(
                "MODEL_SYNTAX_UNSUPPORTED", f"fixed or starting values are not supported: {token}"
            )
        if "-" in token and token != "-":
            first, _, last = token.partition("-")
            if first in columns and last in columns:
                i, j = columns.index(first), columns.index(last)
                if i > j:
                    raise ModelError("MODEL_SYNTAX_INVALID", f"the range runs backwards: {token}")
                out.extend(columns[i : j + 1])
                continue
            match = _RANGE.fullmatch(token)
            if match is None or match["a"] != match["b"] or int(match["n"]) > int(match["m"]):
                raise ModelError("MODEL_SYNTAX_INVALID", f"not a range of variables: {token}")
            out.extend(f"{match['a']}{k}" for k in range(int(match["n"]), int(match["m"]) + 1))
            continue
        if not _NAME.fullmatch(token):
            raise ModelError("MODEL_SYNTAX_INVALID", f"not a variable name: {token}")
        out.append(token)
    return out


def parse_simplis(text: str, columns: Sequence[str] = ()) -> ModelSpec:
    """Read a SIMPLIS model. `columns`: the dataset's column names, for ranges and for telling
    observed from latent variables when the file has no `Latent Variables` line."""
    latent: list[str] = []
    relations: list[tuple[list[str], list[str]]] = []  # (effects, causes)
    covariances: list[tuple[str, str]] = []
    for raw_line in text.replace("\r\n", "\n").split("\n"):
        line = re.sub(r"!.*$", "", raw_line).strip()
        if not line:
            continue
        if found := _LATENT.match(line):
            latent.extend(_names(found.group(1), columns))
            continue
        if found := _COVARY.fullmatch(line.rstrip(".")):
            a, b = (_names(side, columns) for side in found.groups())
            if len(a) != 1 or len(b) != 1:
                raise ModelError("MODEL_SYNTAX_INVALID", f"one pair of errors per line: {line}")
            covariances.append((a[0], b[0]))
            continue
        if _SECTION.match(line):
            continue
        if "->" in line:
            left, _, right = line.partition("->")
            relations.append((_names(right, columns), _names(left, columns)))
            continue
        if "=" in line and not _SKIPPED.match(line):
            left, _, right = line.partition("=")
            if "=" in right:
                raise ModelError("MODEL_SYNTAX_UNSUPPORTED", f"equality constraints: {line}")
            relations.append((_names(left, columns), _names(right, columns)))
            continue
        if _SKIPPED.match(line) or not relations:
            # Before the model starts, a line may be a title without the word Title.
            continue
        raise ModelError("MODEL_SYNTAX_INVALID", f"not a SIMPLIS model line: {line}")
    if not relations:
        raise ModelError("MODEL_SYNTAX_INVALID", "no relationships were found")

    known = set(latent)
    if not known:
        # No `Latent Variables` line: what the data do not have must be latent.
        everything = {name for pair in relations for side in pair for name in side}
        known = {name for name in everything if name not in set(columns)} if columns else set()
        if not known:
            raise ModelError("MODEL_SYNTAX_INVALID", "add a `Latent Variables` line")

    indicators: dict[str, list[str]] = {}
    links: list[tuple[str, str]] = []  # (cause, effect) between latent variables
    for effects, causes in relations:
        for effect in effects:
            if effect in known:
                for cause in causes:
                    if cause not in known:
                        raise ModelError(
                            "MODEL_SYNTAX_UNSUPPORTED",
                            f"an observed variable cannot cause a latent one: {cause} -> {effect}",
                        )
                    if (cause, effect) not in links:
                        links.append((cause, effect))
                continue
            if len(causes) != 1 or causes[0] not in known:
                raise ModelError(
                    "MODEL_SYNTAX_UNSUPPORTED",
                    f"{effect} must load on exactly one latent variable (no cross-loadings)",
                )
            members = indicators.setdefault(causes[0], [])
            if effect in members:
                continue
            if any(effect in other for other in indicators.values()):
                raise ModelError(
                    "MODEL_SYNTAX_UNSUPPORTED", f"{effect} loads on two latent variables"
                )
            members.append(effect)

    # A latent variable without indicators that only points at latent variables is a
    # higher-order construct; its arrows are its dimensions, not structural paths.
    higher: dict[str, list[str]] = {}
    for name in latent or sorted(known):
        if name not in indicators and any(cause == name for cause, _ in links):
            higher[name] = [effect for cause, effect in links if cause == name]
    constructs = [
        {"id": name, "indicators": items, "mode": "reflective"}
        for name, items in indicators.items()
    ] + [
        {"id": name, "indicators": [], "mode": "reflective", "higher_order": {"children": kids}}
        for name, kids in higher.items()
    ]
    # Declared but unused (LISREL accepts them too): left out of the model.
    used = {c["id"] for c in constructs}
    for cause, effect in links:
        if cause not in used or effect not in used:
            missing = effect if cause in used else cause
            raise ModelError("MODEL_SYNTAX_INVALID", f"{missing} has no indicators")
    spec = ModelSpec.from_dict(
        {
            "paradigm": "cb",
            "constructs": constructs,
            "paths": [{"from": c, "to": e} for c, e in links if c not in higher],
            "covariances": [{"a": a, "b": b} for a, b in covariances],
        }
    )
    validate_cb(spec)
    return spec


def to_simplis(spec: ModelSpec) -> str:
    """The model as SIMPLIS `Latent Variables` + `Relationships` lines."""
    if spec.moderations:
        raise ModelError(
            "MODEL_SYNTAX_UNSUPPORTED",
            "a latent interaction needs product indicators, which SIMPLIS syntax cannot create",
        )
    for name in [*(c.id for c in spec.constructs), *spec.indicator_names()]:
        if not _NAME.fullmatch(name):
            raise ModelError("MODEL_SYNTAX_NAME", f"SIMPLIS syntax cannot hold this name: {name}")
    lines = ["Latent Variables " + " ".join(c.id for c in spec.constructs), "Relationships"]
    for c in spec.constructs:
        members = c.higher_order.children if c.higher_order is not None else c.indicators
        lines.append(f"{' '.join(members)} = {c.id}")
    by_to: dict[str, list[str]] = {}
    for p in spec.paths:
        by_to.setdefault(p.target, []).append(p.source)
    for target, sources in by_to.items():
        lines.append(f"{target} = {' '.join(sources)}")
    for cov in spec.covariances:
        lines.append(f"Let the errors of {cov.a} and {cov.b} correlate")
    return "\n".join(lines)
