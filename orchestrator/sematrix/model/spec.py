"""ModelSpec v1 (docs/09-rpc-api.md). Only the parts needed by implemented analyses are parsed."""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any, Literal

from sematrix.errors import ModelError

Mode = Literal["reflective", "formative", "single_item"]
MODES: tuple[str, ...] = ("reflective", "formative", "single_item")
ModerationMethod = Literal["two_stage", "product_indicator", "orthogonal"]
MODERATION_METHODS: tuple[str, ...] = ("two_stage", "product_indicator", "orthogonal")
INTERACTION_SEP = " x "
HypothesisType = Literal["direct", "indirect", "moderation"]
Direction = Literal["positive", "negative", "none"]
HYPOTHESIS_TYPES: tuple[str, ...] = ("direct", "indirect", "moderation")
DIRECTIONS: tuple[str, ...] = ("positive", "negative", "none")


@dataclass(frozen=True)
class HigherOrder:
    """Higher-order construct made of lower-order constructs (ADR-020). v1: two-stage."""

    children: tuple[str, ...]
    method: Literal["two_stage"] = "two_stage"


@dataclass(frozen=True)
class Construct:
    id: str
    indicators: tuple[str, ...]
    mode: Mode = "reflective"
    label: str | None = None
    higher_order: HigherOrder | None = None


@dataclass(frozen=True)
class Path:
    source: str
    target: str


@dataclass(frozen=True)
class Covariance:
    """Error covariance `a ~~ b` between two indicators in CB-SEM (docs/09, ADR-047)."""

    a: str
    b: str


@dataclass(frozen=True)
class Moderation:
    """Moderator on the path iv -> dv (ADR-020). Default method two-stage, as SmartPLS 4.

    The interaction term is named "<iv> x <moderator>" in results. The simple effect
    moderator -> dv is part of every moderation model; it is added when the user did not draw it.
    """

    id: str
    moderator: str
    iv: str
    dv: str
    method: ModerationMethod = "two_stage"

    @property
    def term(self) -> str:
        return f"{self.iv}{INTERACTION_SEP}{self.moderator}"


@dataclass(frozen=True)
class Hypothesis:
    """A stated hypothesis (ADR-020): a direct path, a mediation route, or a moderation.

    `path` is [from, to] for direct, [from, m1, ..., to] for indirect; `moderation` names a
    Moderation id. "Supported" needs significance and the sign of `direction` (docs/08).
    """

    id: str
    type: HypothesisType
    path: tuple[str, ...] = ()
    moderation: str | None = None
    direction: Direction = "positive"


@dataclass(frozen=True)
class GroupSpec:
    """Grouping variable and levels for MGA / MICOM (docs/09)."""

    variable: str
    levels: tuple[str, ...] = ()


@dataclass(frozen=True)
class ModelSpec:
    constructs: tuple[Construct, ...]
    paths: tuple[Path, ...]
    covariances: tuple[Covariance, ...] = ()
    moderations: tuple[Moderation, ...] = ()
    hypotheses: tuple[Hypothesis, ...] = ()
    groups: GroupSpec | None = None
    paradigm: Literal["pls", "cb"] = "pls"
    version: int = 1

    @classmethod
    def from_dict(cls, raw: dict[str, Any]) -> ModelSpec:
        try:
            constructs = tuple(
                Construct(
                    id=str(c["id"]),
                    indicators=tuple(str(i) for i in c.get("indicators") or ()),
                    mode=c.get("mode", "reflective"),
                    label=c.get("label"),
                    higher_order=(
                        HigherOrder(
                            children=tuple(str(x) for x in c["higher_order"]["children"]),
                            method=c["higher_order"].get("method", "two_stage"),
                        )
                        if c.get("higher_order")
                        else None
                    ),
                )
                for c in raw["constructs"]
            )
            paths = tuple(Path(source=str(p["from"]), target=str(p["to"])) for p in raw["paths"])
            covariances = tuple(
                Covariance(a=str(cov["a"]), b=str(cov["b"]))
                for cov in raw.get("covariances") or ()
            )
            moderations = tuple(
                Moderation(
                    id=str(m.get("id") or f"M{n}"),
                    moderator=str(m["moderator"]),
                    iv=str(m["path"][0]),
                    dv=str(m["path"][1]),
                    method=m.get("method", "two_stage"),
                )
                for n, m in enumerate(raw.get("moderations") or [], 1)
            )
            hypotheses = tuple(
                Hypothesis(
                    id=str(h.get("id") or f"H{n}"),
                    type=h["type"],
                    path=tuple(str(x) for x in h.get("path") or ()),
                    moderation=h.get("moderation"),
                    direction=h.get("direction", "positive"),
                )
                for n, h in enumerate(raw.get("hypotheses") or [], 1)
            )
            raw_groups = raw.get("groups")
            groups = (
                GroupSpec(
                    variable=str(raw_groups["variable"]),
                    levels=tuple(str(x) for x in raw_groups.get("levels") or ()),
                )
                if raw_groups
                else None
            )
        except (KeyError, TypeError, IndexError) as exc:
            raise ModelError(
                "MODEL_MALFORMED", f"ModelSpec is missing a required field: {exc}"
            ) from exc
        return cls(
            constructs=constructs,
            paths=paths,
            covariances=covariances,
            moderations=moderations,
            hypotheses=hypotheses,
            groups=groups,
            paradigm=raw.get("paradigm", "pls"),
            version=int(raw.get("version", 1)),
        )

    def indicator_names(self) -> list[str]:
        """All indicators in model order, without duplicates."""
        seen: dict[str, None] = {}
        for construct in self.constructs:
            for indicator in construct.indicators:
                seen.setdefault(indicator)
        return list(seen)

    def structural_paths(self) -> list[Path]:
        """User paths plus what moderation adds: moderator -> dv (if missing) and term -> dv."""
        out = list(self.paths)
        have = {(p.source, p.target) for p in out}
        for m in self.moderations:
            if (m.moderator, m.dv) not in have:
                out.append(Path(m.moderator, m.dv))
                have.add((m.moderator, m.dv))
            out.append(Path(m.term, m.dv))
        return out
