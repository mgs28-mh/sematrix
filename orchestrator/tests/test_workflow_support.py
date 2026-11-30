"""What the screens need from the engine: the UI computes nothing (CLAUDE.md principle 10)."""

from __future__ import annotations

import copy
from pathlib import Path
from typing import Any

import pytest
from samples import sample_result
from test_rpc_schema import NoWorker, _call

from sematrix.narrative.generator import generate_narrative
from sematrix.rpc.server import Server


@pytest.fixture()
def srv(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> tuple[Server, list[dict[str, Any]]]:
    monkeypatch.setenv("SEMATRIX_WORK", str(tmp_path / "work"))
    sent: list[dict[str, Any]] = []
    return Server(sent.append, worker_factory=NoWorker), sent  # type: ignore[arg-type]


def test_group_levels_with_counts(srv: tuple[Server, list[dict[str, Any]]], tmp_path: Path) -> None:
    path = tmp_path / "d.csv"
    path.write_text("g,x\n1,1\n1,2\n2,3\n,4\n", encoding="utf-8")
    dataset = _call(srv, "data.import", {"path": str(path)})
    out = _call(srv, "data.levels", {"dataset_id": dataset["dataset_id"], "column": "g"})
    # The same text the MGA and invariance jobs match: "1", not "1.0".
    assert out["levels"] == [{"value": "1", "n": 2}, {"value": "2", "n": 1}]
    assert out["missing"] == 1
    assert out["too_many"] is False


def test_a_column_of_unique_values_is_not_a_group(
    srv: tuple[Server, list[dict[str, Any]]], tmp_path: Path
) -> None:
    path = tmp_path / "d.csv"
    path.write_text("id\n" + "\n".join(str(i) for i in range(60)) + "\n", encoding="utf-8")
    dataset = _call(srv, "data.import", {"path": str(path)})
    out = _call(srv, "data.levels", {"dataset_id": dataset["dataset_id"], "column": "id"})
    assert out == {"levels": [], "missing": 0, "too_many": True}


def test_compare_two_results(srv: tuple[Server, list[dict[str, Any]]]) -> None:
    a: dict[str, Any] = copy.deepcopy(sample_result())
    a.update(result_id="a", kind="pls.run")
    a["tables"]["path_coefficients"] = {
        "kind": "list",
        "columns": ["from", "to", "value"],
        "data": [["X", "Y", 0.5], ["Z", "Y", 0.2]],
        "meta": a["tables"]["r_squared"]["meta"],
    }
    b: dict[str, Any] = copy.deepcopy(a)
    b.update(result_id="b", kind="cb.run")
    b["tables"] = {
        "cb_paths": {
            "kind": "list",
            "columns": ["from", "to", "est", "std_all"],
            "data": [["X", "Y", 0.9, 0.65]],
            "meta": a["tables"]["r_squared"]["meta"],
        },
        "cb_r2": {
            "kind": "list",
            "columns": ["construct", "r2"],
            "data": [["Y", 0.5]],
            "meta": a["tables"]["r_squared"]["meta"],
        },
    }
    _call(srv, "session.restore", {"results": [a, b]})
    out = _call(srv, "result.compare", {"first_id": "a", "second_id": "b"})
    rows = {(r["section"], r["key"]): r for r in out["rows"]}
    both = rows[("paths", "X -> Y")]
    # Against CB-SEM the standardized estimate is the comparable one.
    assert (both["first"], both["second"]) == (0.5, 0.65)
    assert both["difference"] == pytest.approx(0.15)
    assert both["large"] is True  # more than 0.10 apart (docs/05 section 5)
    only = rows[("paths", "Z -> Y")]
    assert (only["second"], only["difference"], only["large"]) == (None, None, False)
    assert rows[("r_squared", "Y")]["difference"] == pytest.approx(0.5 - 0.56)


def test_sample_size_calculator(srv: tuple[Server, list[dict[str, Any]]]) -> None:
    """Kock & Hadaya (2018): 0.2 needs 155 one-tailed; 197 two-tailed."""
    out = _call(srv, "sample.min_n", {"min_path": 0.2})
    assert (out["one_tailed"], out["two_tailed"]) == (155, 197)


@pytest.mark.parametrize("path", [0, 1.2])
def test_sample_size_calculator_refuses_impossible_paths(
    srv: tuple[Server, list[dict[str, Any]]], path: float
) -> None:
    server, sent = srv
    server.handle_line(
        f'{{"jsonrpc":"2.0","id":1,"method":"sample.min_n","params":{{"min_path":{path}}}}}'
    )
    assert sent[-1]["error"]["data"]["code"] == "SETTING_INVALID"


def test_narrative_names_the_tables_the_docx_prints() -> None:
    out = generate_narrative([sample_result()])
    names = [t["table"] for t in out["tables"]]
    assert names == [
        "outer_loadings",
        "reliability",
        "htmt",
        "r_squared",
        "boot_path_coefficients",
    ]
    assert {t["result_id"] for t in out["tables"]} == {"r_test01"}
