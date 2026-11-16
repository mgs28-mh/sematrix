"""Unit tests for two-way lavaan syntax translation (ADR-019)."""

from __future__ import annotations

from semora.model.syntax import from_lavaan_syntax, to_lavaan_syntax


def test_lavaan_roundtrip() -> None:
    syntax = """
    visual =~ x1 + x2 + x3
    textual =~ x4 + x5 + x6
    textual ~ visual
    """
    spec = from_lavaan_syntax(syntax)
    assert spec.paradigm == "cb"
    assert len(spec.constructs) == 2
    assert len(spec.paths) == 1
    rendered = to_lavaan_syntax(spec)
    reparsed = from_lavaan_syntax(rendered)
    assert [c.id for c in reparsed.constructs] == ["visual", "textual"]
    assert reparsed.paths[0].source == "visual"
    assert reparsed.paths[0].target == "textual"
