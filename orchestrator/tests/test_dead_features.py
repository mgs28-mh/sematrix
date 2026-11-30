"""Features that existed on paper only (audit 2026-11-22, B1-B5, B8, B9, B12-B15, B17, B19)."""

from __future__ import annotations

import copy
import threading
from pathlib import Path
from typing import Any

import pandas as pd
import pytest
from samples import sample_result
from test_rpc_schema import NoWorker

from sematrix import analysis
from sematrix.data.importers import import_data
from sematrix.data.jobdata import write_job_data
from sematrix.errors import DataError, SematrixError
from sematrix.interpret import recommend
from sematrix.interpret.engine import evaluate_result
from sematrix.model.ids import IdMap
from sematrix.model.spec import ModelSpec
from sematrix.model.validate import validate_cvpat
from sematrix.narrative.generator import generate_narrative
from sematrix.result.normalize import build_result
from sematrix.rpc.server import Server

SPEC = ModelSpec.from_dict(
    {
        "constructs": [
            {"id": "QUAL", "indicators": ["q1", "q2", "q3"], "mode": "formative"},
            {"id": "LIKE", "indicators": ["l1", "l2", "l3"], "mode": "reflective"},
        ],
        "paths": [{"from": "QUAL", "to": "LIKE"}],
    }
)


def _list(columns: list[str], data: list[list[Any]]) -> dict[str, Any]:
    return {"kind": "list", "columns": columns, "data": data}


def _pls(kind: str = "pls.run", prefix: str = "") -> dict[str, Any]:
    """A Result shaped like build_result's: n at the top, the catalog's table names."""
    return {
        "kind": kind,
        "n": 120,
        "run_info": {},
        "settings": {"weighting": "factor", "max_iter": 3000, "stop": 1e-7, "missing": "casewise"},
        "constructs": [{"id": "QUAL", "mode": "formative"}, {"id": "LIKE", "mode": "reflective"}],
        "tables": {
            f"{prefix}path_coefficients": _list(["from", "to", "value"], [["QUAL", "LIKE", 0.2]]),
            f"{prefix}outer_loadings": _list(
                ["indicator", "construct", "value"],
                [["q1", "QUAL", 0.41], ["l1", "LIKE", 0.55], ["l2", "LIKE", 0.9]],
            ),
            f"{prefix}reliability": _list(
                ["construct", "alpha", "rho_a", "rho_c", "ave"],
                [["QUAL", None, 1.0, None, None], ["LIKE", 0.7, 0.75, 0.8, 0.48]],
            ),
            f"{prefix}htmt": {
                "kind": "matrix",
                "index": ["QUAL", "LIKE"],
                "columns": ["QUAL", "LIKE"],
                "data": [[None, None], [0.97, None]],
            },
        },
    }


# B2, B5 -----------------------------------------------------------------------------------------


def test_sample_size_reads_n_of_the_result() -> None:
    size = recommend.generate_recommendations(_pls())["sample_size"]
    assert size["n"] == 120
    assert size["min_n_required"] == 155  # (2.486 / 0.2)^2
    assert size["min_n_required_two_tailed"] == 197  # (2.802 / 0.2)^2
    assert "one-tailed" in size["method"]
    assert size["adequate"] is False


# B3, B4 -----------------------------------------------------------------------------------------


@pytest.mark.parametrize(
    ("kind", "prefix", "runner"),
    [("pls.run", "", "run_pls"), ("pls.plsc", "plsc_", "run_pls_plsc")],
)
def test_what_if_compares_like_with_like(
    monkeypatch: pytest.MonkeyPatch, kind: str, prefix: str, runner: str
) -> None:
    seen: list[Any] = []

    def refit(
        worker: Any, data: Any, spec: ModelSpec, settings: Any, tmp_dir: Any
    ) -> dict[str, Any]:
        seen.append((spec, settings))
        out = copy.deepcopy(_pls(kind, prefix))
        out["tables"][f"{prefix}reliability"]["data"][1][3:] = [0.86, 0.66]
        return out

    monkeypatch.setattr(recommend, runner, refit)
    got = recommend.generate_recommendations(
        _pls(kind, prefix), worker=object(), data=pd.DataFrame(), spec=SPEC
    )["what_if"]
    assert [w["indicator"] for w in got] == ["l1"]  # never an item of the formative construct
    assert (got[0]["ave_before"], got[0]["ave_after"]) == (0.48, 0.66)
    assert (got[0]["rho_c_before"], got[0]["rho_c_after"]) == (0.8, 0.86)
    assert seen[0][1].weighting == "factor"
    assert seen[0][1].missing == "casewise"


def test_htmt_advice_skips_formative_constructs() -> None:
    assert recommend.generate_recommendations(_pls())["discriminant"] == []


# B1 ---------------------------------------------------------------------------------------------


def test_warnings_are_unique_and_use_the_users_names() -> None:
    idmap = IdMap.for_model(SPEC)
    raw = {"tables": {}, "warnings": ["c001 and c002 differ", "c001 and c002 differ"]}
    result = build_result("cb.run", raw, idmap, {}, {}, spec=SPEC)
    assert [w["params"]["message"] for w in result["warnings"]] == ["QUAL and LIKE differ"]


# B8, B9 -----------------------------------------------------------------------------------------


def test_significance_mark_follows_alpha() -> None:
    result: dict[str, Any] = copy.deepcopy(sample_result())
    result["settings"] = {"alpha": 0.01}
    result["tables"]["boot_path_coefficients"]["data"] = [["X", "Y", 0.2, 0.2, 0.08, 2.5, 0.013]]
    found = evaluate_result(result)["tables"]["boot_path_coefficients"][0]
    assert found["status"] == "fail"
    assert found["threshold"] == "< 0.01"


@pytest.mark.parametrize(
    ("method", "phrase"), [("orthogonal", "orthogonal"), ("product_indicator", "product indicator")]
)
def test_moderation_method_is_named(method: str, phrase: str) -> None:
    result: dict[str, Any] = copy.deepcopy(sample_result())
    result["moderation_methods"] = [method]
    result["tables"]["simple_slopes"] = _list(
        ["moderator", "iv", "dv", "level", "slope"], [["W", "X", "Y", 0, 0.4]]
    )
    text = generate_narrative([result])["text"]
    assert phrase in text
    assert "two-stage" not in text


def test_plspredict_folds_come_from_the_run() -> None:
    result: dict[str, Any] = copy.deepcopy(sample_result())
    result.update(kind="pls.predict", settings={"folds": 5, "reps": 3})
    assert "5-fold, 3 repetisi" in generate_narrative([result])["text"]


# B12-B15 ----------------------------------------------------------------------------------------


def test_windows_ansi_csv(tmp_path: Path) -> None:
    path = tmp_path / "ansi.csv"
    path.write_bytes("kota;x1\nCafé;3,5\n".encode("cp1252"))
    ds = import_data(path)
    assert ds.frame["kota"].tolist() == ["Café"]
    assert ds.frame["x1"].tolist() == [3.5]
    assert ds.meta["options"]["encoding"] == "cp1252"


def test_comma_inside_text_is_not_a_decimal_comma(tmp_path: Path) -> None:
    path = tmp_path / "dec.csv"
    path.write_text("id;kota;nilai\n1;Jakarta;4.25\n2;Blok 1,2;3.5\n", encoding="utf-8")
    ds = import_data(path)
    assert ds.meta["options"]["decimal"] == "."
    assert ds.frame["nilai"].tolist() == [4.25, 3.5]


def test_duplicate_header_is_refused_in_csv(tmp_path: Path) -> None:
    path = tmp_path / "dup.csv"
    path.write_text("a,a,b\n1,2,3\n", encoding="utf-8")
    with pytest.raises(DataError) as caught:
        import_data(path)
    assert caught.value.code == "DATA_DUPLICATE_COLUMN"


def test_duplicate_header_is_refused_in_xlsx(tmp_path: Path) -> None:
    path = tmp_path / "dup.xlsx"
    pd.DataFrame([["a", "a"], [1, 2]]).to_excel(path, index=False, header=False)
    with pytest.raises(DataError) as caught:
        import_data(path)
    assert caught.value.code == "DATA_DUPLICATE_COLUMN"


def test_xls_says_what_to_do(tmp_path: Path) -> None:
    path = tmp_path / "old.xls"
    path.write_bytes(b"not read")
    with pytest.raises(DataError) as caught:
        import_data(path)
    assert caught.value.code == "DATA_XLS_UNSUPPORTED"


# B17 --------------------------------------------------------------------------------------------


def test_numeric_categories_have_no_decimal_point(tmp_path: Path) -> None:
    frame = pd.DataFrame({"x": [1.0, 2.0], "gender": [1.0, float("nan")]})
    out = tmp_path / "job.parquet"
    write_job_data(frame, IdMap.for_columns(["x"]), out, text_columns={"gender": "g001"})
    assert pd.read_parquet(out)["g001"].tolist()[0] == "1"


def test_value_labels_name_the_categories() -> None:
    result = {
        "tables": {
            "frequencies": _list(
                ["variable", "category", "n", "share"],
                [["gender", "1", 60, 0.6], ["gender", "2", 40, 0.4]],
            )
        }
    }
    analysis.apply_value_labels(result, {"gender": {"1.0": "Pria", "2.0": "Wanita"}})
    assert [row[1] for row in result["tables"]["frequencies"]["data"]] == ["Pria", "Wanita"]


# B19 --------------------------------------------------------------------------------------------


def test_slow_what_if_does_not_block_other_requests(monkeypatch: pytest.MonkeyPatch) -> None:
    release = threading.Event()
    replied = threading.Event()
    sent: list[dict[str, Any]] = []

    def send(message: dict[str, Any]) -> None:
        sent.append(message)
        if message.get("id") == 1:
            replied.set()

    server = Server(send, worker_factory=NoWorker)  # type: ignore[arg-type]

    def slow(params: dict[str, Any]) -> dict[str, Any]:
        release.wait(5)
        return {"what_if": [], "discriminant": []}

    server._methods["interpret.recommend"] = slow
    server._methods["test.ping"] = lambda params: {"pong": True}
    server.handle_line(
        '{"jsonrpc":"2.0","id":1,"method":"interpret.recommend",'
        '"params":{"result_id":"r","dataset_id":"d","model":{}}}'
    )
    server.handle_line('{"jsonrpc":"2.0","id":2,"method":"test.ping","params":{}}')
    assert [m["id"] for m in sent] == [2]
    release.set()
    assert replied.wait(5)


# CVPAT ------------------------------------------------------------------------------------------


def test_cvpat_refuses_what_csem_would_drop() -> None:
    spec = ModelSpec.from_dict(
        {
            "constructs": [
                {"id": name, "indicators": [f"{name}1", f"{name}2"]} for name in ("X", "W", "Y")
            ],
            "paths": [{"from": "X", "to": "Y"}, {"from": "W", "to": "Y"}],
            "moderations": [{"id": "M1", "moderator": "W", "path": ["X", "Y"]}],
        }
    )
    with pytest.raises(SematrixError) as caught:
        validate_cvpat(spec)
    assert caught.value.code == "MODEL_UNSUPPORTED"


def test_advice_does_not_choke_on_cb_settings() -> None:
    """Evaluating any result asks for advice; CB settings are not PLS settings."""
    result = {"kind": "cb.run", "settings": {"missing": "fiml"}, "tables": {}}
    assert recommend.generate_recommendations(result)["what_if"] == []


def test_sample_size_ignores_negligible_paths() -> None:
    """A path of 0.009 would ask for 73,424 respondents; nobody plans to detect it."""
    result = _pls()
    rows = [["A", "Y", 0.009], ["B", "Y", 0.15]]
    result["tables"]["path_coefficients"]["data"] = rows
    assert recommend.generate_recommendations(result)["sample_size"]["min_path"] == 0.15
    result["tables"]["path_coefficients"]["data"] = rows[:1]
    assert recommend.generate_recommendations(result)["sample_size"] is None
