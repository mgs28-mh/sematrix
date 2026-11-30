"""Safe identifiers (ADR-016): R never sees original column or construct names."""

from __future__ import annotations

from dataclasses import dataclass, field

from sematrix.model.spec import INTERACTION_SEP, ModelSpec

R_INTERACTION_SEP = "*"  # seminr names an interaction term "<iv>*<moderator>"
R_TWO_STAGE_SUFFIX = "_intxn"
R_ROUTE_SEP = "|"  # a mediation route from R: construct ids joined by "|"
ROUTE_SEP = " -> "  # ... and its two-stage indicator "<iv>*<moderator>_intxn"


@dataclass(frozen=True)
class IdMap:
    """Two-way mapping between user names and safe ids (`i0001`, `c001`, `g01`)."""

    indicators: dict[str, str] = field(default_factory=dict)
    constructs: dict[str, str] = field(default_factory=dict)
    groups: dict[str, str] = field(default_factory=dict)

    @classmethod
    def for_model(cls, spec: ModelSpec) -> IdMap:
        return cls.for_models(spec)

    @classmethod
    def for_models(cls, *specs: ModelSpec) -> IdMap:
        ind_names = list(dict.fromkeys(n for s in specs for n in s.indicator_names()))
        con_ids = list(dict.fromkeys(c.id for s in specs for c in s.constructs))
        indicators = {name: f"i{n:04d}" for n, name in enumerate(ind_names, 1)}
        constructs = {cid: f"c{n:03d}" for n, cid in enumerate(con_ids, 1)}
        for s in specs:
            for m in s.moderations:
                term = f"{constructs[m.iv]}{R_INTERACTION_SEP}{constructs[m.moderator]}"
                constructs[m.term] = term
        groups: dict[str, str] = {}
        for s in specs:
            if s.groups is not None:
                for lvl in s.groups.levels:
                    if lvl not in groups:
                        groups[lvl] = f"g{len(groups) + 1:02d}"
        return cls(indicators=indicators, constructs=constructs, groups=groups)

    @classmethod
    def for_columns(cls, names: list[str]) -> IdMap:
        """Safe ids for data columns that are not (yet) part of a model, e.g. for descriptives."""
        return cls(indicators={name: f"i{n:04d}" for n, name in enumerate(names, 1)})

    def indicator_id(self, name: str) -> str:
        return self.indicators[name]

    def construct_id(self, name: str) -> str:
        return self.constructs[name]

    def name_of(self, safe_id: str) -> str:
        """Original name for a safe id of either kind. Unknown ids are an error, never a guess."""
        reverse = self._reverse()
        if safe_id in reverse:
            return reverse[safe_id]
        # Mediation route: "c001|c005|c008" -> "COMP -> CUSA -> CUSL".
        if R_ROUTE_SEP in safe_id:
            return ROUTE_SEP.join(self.name_of(part) for part in safe_id.split(R_ROUTE_SEP))
        # Two-stage interaction indicator: seminr names it "<term>_intxn".
        if safe_id.endswith(R_TWO_STAGE_SUFFIX):
            return self.name_of(safe_id[: -len(R_TWO_STAGE_SUFFIX)])
        # Product indicators of a moderation: "i0001*i0010" -> "comp_1 x switch_1".
        parts = safe_id.split(R_INTERACTION_SEP)
        if len(parts) > 1:
            return INTERACTION_SEP.join(reverse[part] for part in parts)
        raise KeyError(safe_id)

    def _reverse(self) -> dict[str, str]:
        reverse = {safe: name for name, safe in self.indicators.items()}
        reverse.update({safe: name for name, safe in self.constructs.items()})
        reverse.update({safe: name for name, safe in self.groups.items()})
        return reverse
