"""Structural checks on a PLS ModelSpec before anything is sent to R."""

from __future__ import annotations

from sematrix.errors import ModelError
from sematrix.model.spec import (
    DIRECTIONS,
    HYPOTHESIS_TYPES,
    MODERATION_METHODS,
    MODES,
    ModelSpec,
    Path,
)


def validate_pls(spec: ModelSpec) -> None:
    """Raise ModelError with a stable code for the first problem found."""
    if spec.covariances:
        raise ModelError(
            "MODEL_PLS_COVARIANCE",
            "PLS-SEM does not support error covariances; use CB-SEM for this model",
        )
    if not spec.constructs:
        raise ModelError("MODEL_EMPTY", "the model has no constructs")

    ids = [c.id for c in spec.constructs]
    for cid in ids:
        if ids.count(cid) > 1:
            raise ModelError(
                "MODEL_DUPLICATE_CONSTRUCT", f"construct id used more than once: {cid}"
            )

    owner: dict[str, str] = {}
    for construct in spec.constructs:
        if construct.mode not in MODES:
            raise ModelError("MODEL_INVALID_MODE", f"{construct.id}: unknown mode {construct.mode}")
        if construct.higher_order is not None:
            if construct.indicators:
                raise ModelError(
                    "MODEL_INVALID_HOC",
                    f"{construct.id}: a higher-order construct has no indicators",
                )
            continue
        if not construct.indicators:
            raise ModelError("MODEL_NO_INDICATORS", f"construct {construct.id} has no indicators")
        if construct.mode == "single_item" and len(construct.indicators) != 1:
            raise ModelError(
                "MODEL_SINGLE_ITEM", f"{construct.id}: single_item needs one indicator"
            )
        if len(set(construct.indicators)) != len(construct.indicators):
            raise ModelError("MODEL_DUPLICATE_INDICATOR", f"{construct.id} repeats an indicator")
        for indicator in construct.indicators:
            if indicator in owner:
                raise ModelError(
                    "MODEL_DUPLICATE_INDICATOR",
                    f"indicator {indicator} belongs to both {owner[indicator]} and {construct.id}",
                )
            owner[indicator] = construct.id

    if not spec.paths:
        raise ModelError("MODEL_NO_PATHS", "the model has no structural paths")

    known = set(ids)
    seen: set[tuple[str, str]] = set()
    for path in spec.paths:
        for end in (path.source, path.target):
            if end not in known:
                raise ModelError(
                    "MODEL_UNKNOWN_CONSTRUCT", f"path refers to unknown construct {end}"
                )
        if path.source == path.target:
            raise ModelError("MODEL_CYCLE", f"construct {path.source} points to itself")
        if (path.source, path.target) in seen:
            raise ModelError(
                "MODEL_DUPLICATE_PATH", f"path {path.source} -> {path.target} repeated"
            )
        seen.add((path.source, path.target))

    children = _check_higher_order(spec, known)
    _check_moderations(spec, known, seen)
    _check_hypotheses(spec, seen)
    paths = [p for p in spec.structural_paths() if p.source in known]  # without the terms
    connected = {p.source for p in paths} | {p.target for p in paths}
    for cid in ids:
        if cid not in connected and cid not in children:
            raise ModelError("MODEL_UNCONNECTED", f"construct {cid} has no structural path")

    _check_acyclic(spec, paths)


def _check_moderations(spec: ModelSpec, known: set[str], paths: set[tuple[str, str]]) -> None:
    """A moderator acts on an existing path iv -> dv and is a construct other than iv and dv."""
    terms: set[str] = set()
    unordered: set[tuple[str, str, str]] = set()
    for m in spec.moderations:
        if m.method not in MODERATION_METHODS:
            raise ModelError("MODEL_INVALID_MODERATION", f"{m.id}: unknown method {m.method}")
        for end in (m.moderator, m.iv, m.dv):
            if end not in known:
                raise ModelError(
                    "MODEL_UNKNOWN_CONSTRUCT", f"{m.id} refers to unknown construct {end}"
                )
        if (m.iv, m.dv) not in paths:
            raise ModelError(
                "MODEL_INVALID_MODERATION", f"{m.id}: no path {m.iv} -> {m.dv} to moderate"
            )
        if m.moderator in (m.iv, m.dv):
            raise ModelError(
                "MODEL_INVALID_MODERATION", f"{m.id}: moderator must differ from {m.iv} and {m.dv}"
            )
        if m.term in known or m.term in terms:
            raise ModelError("MODEL_INVALID_MODERATION", f"{m.id}: {m.term} already exists")
        pair = (min(m.iv, m.moderator), max(m.iv, m.moderator), m.dv)
        if pair in unordered:
            raise ModelError(
                "MODEL_INVALID_MODERATION",
                f"{m.id}: duplicate interaction between {m.iv} and {m.moderator} on {m.dv}",
            )
        terms.add(m.term)
        unordered.add(pair)


def _check_acyclic(spec: ModelSpec, paths: list[Path]) -> None:
    """PLS path models must be recursive (a DAG). Kahn's algorithm."""
    indegree = {c.id: 0 for c in spec.constructs}
    children: dict[str, list[str]] = {c.id: [] for c in spec.constructs}
    for path in paths:
        indegree[path.target] += 1
        children[path.source].append(path.target)
    queue = [cid for cid, deg in indegree.items() if deg == 0]
    visited = 0
    while queue:
        node = queue.pop()
        visited += 1
        for child in children[node]:
            indegree[child] -= 1
            if indegree[child] == 0:
                queue.append(child)
    if visited != len(indegree):
        raise ModelError("MODEL_CYCLE", "the structural model contains a cycle")


def _check_hypotheses(spec: ModelSpec, paths: set[tuple[str, str]]) -> None:
    """Each hypothesis points at a path, a route of existing paths, or a moderation."""
    ids: set[str] = set()
    moderations = {m.id for m in spec.moderations}
    for h in spec.hypotheses:
        if h.id in ids:
            raise ModelError("MODEL_INVALID_HYPOTHESIS", f"hypothesis id used twice: {h.id}")
        ids.add(h.id)
        if h.type not in HYPOTHESIS_TYPES or h.direction not in DIRECTIONS:
            raise ModelError("MODEL_INVALID_HYPOTHESIS", f"{h.id}: unknown type or direction")
        if h.type == "moderation":
            if h.moderation not in moderations:
                raise ModelError("MODEL_INVALID_HYPOTHESIS", f"{h.id}: unknown moderation")
            continue
        wanted = 2 if h.type == "direct" else 3
        if len(h.path) < wanted or (h.type == "direct" and len(h.path) != 2):
            raise ModelError("MODEL_INVALID_HYPOTHESIS", f"{h.id}: path has the wrong length")
        for a, b in zip(h.path, h.path[1:], strict=False):
            if (a, b) not in paths:
                raise ModelError("MODEL_INVALID_HYPOTHESIS", f"{h.id}: no path {a} -> {b}")


def _check_higher_order(spec: ModelSpec, known: set[str]) -> set[str]:
    """Two-stage HOC: >= 2 lower-order constructs, each in one HOC, without structural paths of
    their own (in the second stage only the HOC is in the structural model, docs/04)."""
    owner: dict[str, str] = {}
    hocs = {c.id for c in spec.constructs if c.higher_order is not None}
    on_paths = {p.source for p in spec.paths} | {p.target for p in spec.paths}
    for construct in spec.constructs:
        if construct.higher_order is None:
            continue
        kids = construct.higher_order.children
        if construct.higher_order.method != "two_stage":
            raise ModelError("MODEL_INVALID_HOC", f"{construct.id}: only two_stage is available")
        if len(kids) < 2 or len(set(kids)) != len(kids):
            raise ModelError(
                "MODEL_INVALID_HOC", f"{construct.id} needs two or more distinct dimensions"
            )
        for kid in kids:
            if kid not in known or kid in hocs:
                raise ModelError(
                    "MODEL_INVALID_HOC", f"{construct.id}: {kid} is not a lower-order construct"
                )
            if kid in owner:
                raise ModelError(
                    "MODEL_INVALID_HOC", f"{kid} belongs to {owner[kid]} and {construct.id}"
                )
            if kid in on_paths:
                raise ModelError(
                    "MODEL_INVALID_HOC",
                    f"{kid} is a dimension of {construct.id} and cannot have paths",
                )
            owner[kid] = construct.id
    return set(owner)


def validate_plsc(spec: ModelSpec) -> None:
    """Validate a ModelSpec for PLSc (no moderation or higher-order constructs in v1)."""
    validate_pls(spec)
    if spec.moderations:
        raise ModelError("MODEL_UNSUPPORTED", "PLSc does not support moderation models in v1")
    if any(c.higher_order is not None for c in spec.constructs):
        raise ModelError("MODEL_UNSUPPORTED", "PLSc does not support higher-order constructs in v1")


def validate_mga(spec: ModelSpec) -> None:
    """Validate a ModelSpec for MGA / MICOM (requires groups with >= 2 levels; no mod/HOC)."""
    validate_pls(spec)
    if spec.moderations:
        raise ModelError("MODEL_UNSUPPORTED", "MGA/MICOM does not support moderation models in v1")
    if any(c.higher_order is not None for c in spec.constructs):
        raise ModelError(
            "MODEL_UNSUPPORTED", "MGA/MICOM does not support higher-order constructs in v1"
        )
    if spec.groups is None or not spec.groups.variable or len(spec.groups.levels) < 2:
        raise ModelError(
            "MODEL_INVALID_GROUPS",
            "MGA/MICOM requires a grouping variable with at least two levels",
        )


def validate_cb(spec: ModelSpec) -> None:
    """CB-SEM fits common factors only. What it cannot fit is refused, never dropped silently."""
    if not spec.constructs:
        raise ModelError("MODEL_EMPTY", "model has no constructs")
    owner: set[str] = set()
    ids: set[str] = set()
    for c in spec.constructs:
        if c.id in ids:
            raise ModelError(
                "MODEL_DUPLICATE_CONSTRUCT", f"construct id used more than once: {c.id}"
            )
        ids.add(c.id)
        if c.higher_order is not None:
            if c.indicators:
                raise ModelError(
                    "MODEL_INVALID_HOC",
                    f"{c.id}: a higher-order construct has no indicators",
                )
            continue
        if c.mode == "formative":
            raise ModelError(
                "MODEL_CB_FORMATIVE", f"{c.id} is formative; CB-SEM here fits reflective models"
            )
        if not c.indicators:
            raise ModelError("MODEL_NO_INDICATORS", f"construct {c.id} has no indicators")
        for indicator in c.indicators:
            if indicator in owner:
                raise ModelError("MODEL_DUPLICATE_INDICATOR", f"duplicate indicator: {indicator}")
            owner.add(indicator)
    _check_higher_order(spec, ids)
    seen_paths = {(p.source, p.target) for p in spec.paths}
    _check_moderations(spec, ids, seen_paths)
    for path in spec.paths:
        if path.source not in ids or path.target not in ids:
            raise ModelError("MODEL_UNKNOWN_CONSTRUCT", "a path refers to an unknown construct")
    seen_covs: set[tuple[str, str]] = set()
    for cov in spec.covariances:
        if cov.a == cov.b:
            raise ModelError(
                "MODEL_INVALID_COVARIANCE", f"covariance must link two distinct indicators: {cov.a}"
            )
        if cov.a not in owner or cov.b not in owner:
            raise ModelError(
                "MODEL_INVALID_COVARIANCE",
                f"covariance refers to an unknown indicator: {cov.a} ~~ {cov.b}",
            )
        pair = (min(cov.a, cov.b), max(cov.a, cov.b))
        if pair in seen_covs:
            raise ModelError(
                "MODEL_DUPLICATE_COVARIANCE", f"covariance {cov.a} ~~ {cov.b} repeated"
            )
        seen_covs.add(pair)
    # With the moderator -> dv effects that a moderation adds, without the interaction terms.
    _check_acyclic(spec, [p for p in spec.structural_paths() if p.source in ids])


def validate_cb_measurement(spec: ModelSpec) -> None:
    """Invariance and nested comparison: a latent interaction would have to be left out there."""
    validate_cb(spec)
    if spec.moderations:
        raise ModelError(
            "MODEL_CB_MODERATION",
            "invariance and model comparison do not support latent interactions",
        )


def validate_cvpat(spec: ModelSpec) -> None:
    """CVPAT runs in cSEM, whose syntax here has no interaction or higher-order terms."""
    validate_pls(spec)
    if spec.moderations or any(c.higher_order is not None for c in spec.constructs):
        raise ModelError(
            "MODEL_UNSUPPORTED", "CVPAT does not support moderation or higher-order models in v1"
        )
