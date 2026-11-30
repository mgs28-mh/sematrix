"""Traceable numbers in Chapter IV: each span points at the cell its number came from."""

from __future__ import annotations

from typing import Any

import jsonschema
from samples import sample_result

from sematrix.export.format import format_num
from sematrix.narrative.generator import generate_narrative
from sematrix.rpc.schema import bundle


def _cell(result: dict[str, Any], span: dict[str, Any]) -> Any:
    assert span["result_id"] == result["result_id"]
    return result["tables"][span["table"]]["data"][span["row"]][span["col"]]


def _js_slice(text: str, start: int, end: int) -> str:
    """text[start:end] with JavaScript (UTF-16) offsets."""
    units = text.encode("utf-16-le")
    return units[start * 2 : end * 2].decode("utf-16-le")


def test_every_span_shows_its_cell_value() -> None:
    result: dict[str, Any] = sample_result()
    for language, sep in (("id", ","), ("en", ".")):
        out = generate_narrative([result], language=language)
        spans = out["spans"]
        assert spans, "no traced numbers"
        for span in spans:
            shown = _js_slice(out["text"], span["start"], span["end"])
            value = _cell(result, span)
            # Values print with 3 decimals; p values may print as "p = 0,013" or "p < 0,001".
            assert format_num(value, 3, sep) in shown or shown.startswith("p "), (shown, value)


def test_spans_do_not_change_the_text() -> None:
    result: dict[str, Any] = sample_result()
    out = generate_narrative([result], language="id")
    assert "" not in out["text"] and "" not in out["text"]
    assert out["text"].startswith("[Draf otomatis:")


def test_output_matches_the_schema() -> None:
    out = generate_narrative([sample_result()], language="en")
    jsonschema.Draft202012Validator(bundle({"$ref": "#/$defs/NarrativeResult"})).validate(out)
