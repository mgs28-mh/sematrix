"""CB-SEM: the numbers reported are the ones the model asks for (audit 2026-11-22, C1-C15).

Expected values come from calling lavaan 0.7-3 / semTools 0.5-10 directly on corp_rep (complete
cases, n = 336) and Holzinger & Swineford (1939), and from the rule stated with each test.
"""

from __future__ import annotations

from pathlib import Path
from typing import Any

import pandas as pd
import pytest

from sematrix.analysis import run_cb_compare, run_cb_invariance, run_cb_sem
from sematrix.errors import SematrixError
from sematrix.jobs.rworker_client import RWorker
from sematrix.model.spec import ModelSpec
from sematrix.settings import CbSettings

HERE = Path(__file__).parent


def _items(prefix: str, n: int) -> list[str]:
    return [f"{prefix}_{i}" for i in range(1, n + 1)]


COMP = {"id": "COMP", "indicators": _items("comp", 3), "mode": "reflective"}
LIKE = {"id": "LIKE", "indicators": _items("like", 3), "mode": "reflective"}
CUSA = {"id": "CUSA", "indicators": ["cusa"], "mode": "single_item"}
CUSL = {"id": "CUSL", "indicators": _items("cusl", 3), "mode": "reflective"}
CONSTRUCTS = [COMP, LIKE, CUSA, CUSL]
PATHS = [
    {"from": "COMP", "to": "CUSA"},
    {"from": "COMP", "to": "CUSL"},
    {"from": "LIKE", "to": "CUSA"},
    {"from": "LIKE", "to": "CUSL"},
    {"from": "CUSA", "to": "CUSL"},
]
HS = [
    {"id": name, "indicators": [f"x{i}" for i in numbers], "mode": "reflective"}
    for name, numbers in (("visual", (1, 2, 3)), ("textual", (4, 5, 6)), ("speed", (7, 8, 9)))
]


def _spec(
    constructs: list[dict[str, Any]] | None = None,
    paths: list[dict[str, str]] | None = None,
    **more: Any,
) -> ModelSpec:
    return ModelSpec.from_dict(
        {
            "constructs": CONSTRUCTS if constructs is None else constructs,
            "paths": PATHS if paths is None else paths,
            **more,
        }
    )


@pytest.fixture(scope="module")
def complete(corp_rep: pd.DataFrame) -> pd.DataFrame:
    return corp_rep.dropna().copy()


@pytest.fixture(scope="module")
def hs() -> pd.DataFrame:
    return pd.read_csv(HERE / "datasets" / "hs1939.csv")


@pytest.fixture(scope="module")
def structural(worker: RWorker, complete: pd.DataFrame) -> dict[str, Any]:
    return run_cb_sem(worker, complete, _spec())


def _rows(result: dict[str, Any], table: str) -> list[dict[str, Any]]:
    tbl = result["tables"][table]
    return [dict(zip(tbl["columns"], row, strict=True)) for row in tbl["data"]]


def _fit(result: dict[str, Any]) -> dict[str, Any]:
    return {r["measure"]: r["value"] for r in _rows(result, "cb_fit_measures")}


def test_cr_of_endogenous_factor_comes_from_the_cfa(structural: dict[str, Any]) -> None:
    cr = {r["construct"]: r["cr"] for r in _rows(structural, "cb_reliability")}
    assert cr["CUSL"] == pytest.approx(0.8558, abs=0.0015)  # was 0.579 (residual variance only)
    assert cr["COMP"] == pytest.approx(0.7877, abs=0.0015)
    assert cr["LIKE"] == pytest.approx(0.8240, abs=0.0015)
    assert "CUSA" not in cr


def test_ave_is_not_shifted_by_a_single_item(
    worker: RWorker, complete: pd.DataFrame, corp_rep: pd.DataFrame, structural: dict[str, Any]
) -> None:
    ave = {r["construct"]: r["ave"] for r in _rows(structural, "cb_reliability")}
    assert ave["COMP"] == pytest.approx(0.545, abs=0.005)
    assert ave["CUSL"] == pytest.approx(0.656, abs=0.001)

    fiml = run_cb_sem(worker, corp_rep, _spec())
    assert fiml["n"] == 344
    ave_fiml = {r["construct"]: r["ave"] for r in _rows(fiml, "cb_reliability")}
    assert ave_fiml["CUSL"] == pytest.approx(0.658, abs=0.001)


def test_ave_does_not_depend_on_construct_order(worker: RWorker, complete: pd.DataFrame) -> None:
    last = run_cb_sem(worker, complete, _spec([COMP, LIKE, CUSL, CUSA], []))
    first = run_cb_sem(worker, complete, _spec([CUSA, COMP, LIKE, CUSL], []))
    a = {r["construct"]: r["ave"] for r in _rows(last, "cb_reliability")}
    b = {r["construct"]: r["ave"] for r in _rows(first, "cb_reliability")}
    for name in ("COMP", "LIKE", "CUSL"):
        assert b[name] == pytest.approx(a[name], abs=1e-4), name


def test_gfi_follows_amos(worker: RWorker, hs: pd.DataFrame) -> None:
    """ADR-028: Joreskog-Sorbom GFI; AGFI = 1 - (p(p+1)/2 / df)(1 - GFI)."""
    fit = _fit(run_cb_sem(worker, hs, _spec(HS, [])))
    assert fit["gfi"] == pytest.approx(0.9433, abs=0.0005)
    assert fit["gfi_lavaan"] == pytest.approx(0.9594, abs=0.0005)
    assert fit["agfi"] == pytest.approx(0.894, abs=0.0015)
    assert fit["agfi"] < fit["gfi"]
    assert fit["cmin_df"] == pytest.approx(85.306 / 24, abs=0.001)
    assert 0 <= fit["pclose"] <= 1


def test_gfi_is_left_empty_under_fiml(worker: RWorker, corp_rep: pd.DataFrame) -> None:
    fit = _fit(run_cb_sem(worker, corp_rep, _spec()))
    assert fit["gfi"] is None
    assert fit["agfi"] is None


def test_htmt_is_htmt_not_htmt2(structural: dict[str, Any]) -> None:
    table = structural["tables"]["cb_htmt"]
    index, columns = table["index"], table["columns"]

    def value(row: str, col: str) -> float:
        return table["data"][index.index(row)][columns.index(col)]

    assert value("LIKE", "COMP") == pytest.approx(0.781, abs=0.001)  # HTMT2 is 0.778
    assert value("CUSL", "COMP") == pytest.approx(0.531, abs=0.001)
    assert value("CUSL", "LIKE") == pytest.approx(0.733, abs=0.001)
    assert table["data"][0][0] is None  # no diagonal


def test_indirect_and_total_effects_use_the_users_names(structural: dict[str, Any]) -> None:
    rows = {(r["route"], r["effect"]): r["est"] for r in _rows(structural, "cb_defined")}
    b = {(r["from"], r["to"]): r["est"] for r in _rows(structural, "cb_paths")}
    indirect = b[("COMP", "CUSA")] * b[("CUSA", "CUSL")]
    assert rows[("COMP -> CUSA -> CUSL", "indirect")] == pytest.approx(indirect, abs=1e-8)
    total = indirect + b[("COMP", "CUSL")]
    assert rows[("COMP -> CUSL", "total")] == pytest.approx(total, abs=1e-8)
    assert "c00" not in str(structural["tables"]["cb_defined"]["data"])


def test_two_mediators_in_a_chain(worker: RWorker, complete: pd.DataFrame) -> None:
    chain = [
        {"from": "COMP", "to": "LIKE"},
        {"from": "LIKE", "to": "CUSA"},
        {"from": "CUSA", "to": "CUSL"},
    ]
    result = run_cb_sem(worker, complete, _spec(paths=chain))
    routes = {r["route"] for r in _rows(result, "cb_defined") if r["effect"] == "indirect"}
    assert "COMP -> LIKE -> CUSA -> CUSL" in routes


@pytest.mark.parametrize(
    ("change", "code"),
    [
        ({"constructs": [{**COMP, "mode": "formative"}, LIKE, CUSA, CUSL]}, "MODEL_CB_FORMATIVE"),
    ],
)
def test_what_cb_cannot_fit_is_refused(
    worker: RWorker, complete: pd.DataFrame, change: dict[str, Any], code: str
) -> None:
    with pytest.raises(SematrixError) as caught:
        run_cb_sem(worker, complete, _spec(**change))
    assert caught.value.code == code


def test_bollen_stine_reports_its_own_p(worker: RWorker, complete: pd.DataFrame) -> None:
    settings = CbSettings(bollen_stine=True, bootstrap=200, seed=1234)
    fit = _fit(run_cb_sem(worker, complete, _spec(), settings))
    # None of 200 transformed-data statistics reaches 105.1.
    assert fit["pvalue_bollen_stine"] == pytest.approx(0.0, abs=0.01)
    assert fit["pvalue"] == pytest.approx(2.8365e-10, rel=0.01)
    good = run_cb_sem(
        worker, complete, _spec([COMP, CUSL], []), CbSettings(bollen_stine=True, bootstrap=200)
    )
    p = _fit(good)["pvalue_bollen_stine"]
    again = run_cb_sem(
        worker, complete, _spec([COMP, CUSL], []), CbSettings(bollen_stine=True, bootstrap=200)
    )
    assert 0 <= p <= 1
    assert p == _fit(again)["pvalue_bollen_stine"]


def test_bollen_stine_refuses_missing_data_clearly(worker: RWorker, corp_rep: pd.DataFrame) -> None:
    with pytest.raises(SematrixError) as caught:
        run_cb_sem(worker, corp_rep, _spec(), CbSettings(bollen_stine=True, bootstrap=50))
    assert caught.value.code == "CB_BOLLEN_MISSING"


def test_bootstrap_gives_intervals(worker: RWorker, complete: pd.DataFrame) -> None:
    settings = CbSettings(se="bootstrap", bootstrap=100)
    result = run_cb_sem(worker, complete, _spec(), settings)
    for row in _rows(result, "cb_paths"):
        assert row["ci_lo"] < row["est"] < row["ci_hi"]


@pytest.mark.parametrize("estimator", ["MLR", "WLSMV"])
def test_robust_estimators_get_robust_se(
    worker: RWorker, complete: pd.DataFrame, estimator: str
) -> None:
    model = _spec([COMP, LIKE, CUSL], [])
    more: dict[str, Any] = {"ordered": True} if estimator == "WLSMV" else {}
    default = run_cb_sem(worker, complete, model, CbSettings(estimator=estimator, **more))
    robust = run_cb_sem(
        worker, complete, model, CbSettings(estimator=estimator, se="robust", **more)
    )
    assert [r["se"] for r in _rows(default, "cb_loadings")] == pytest.approx(
        [r["se"] for r in _rows(robust, "cb_loadings")]
    )
    assert default["settings"]["se"] == "robust"
    if estimator == "WLSMV":
        assert _rows(default, "cb_loadings")[1]["se"] == pytest.approx(0.0468, abs=0.001)


def test_wlsmv_with_a_single_item_is_identified(worker: RWorker, complete: pd.DataFrame) -> None:
    settings = CbSettings(estimator="WLSMV", ordered=True)
    result = run_cb_sem(worker, complete, _spec(), settings)
    fit = _fit(result)
    assert fit["df"] == 30
    assert fit["chisq"] == pytest.approx(190.757, abs=0.01)
    assert fit["cfi"] is not None
    assert "CB_SINGLE_ITEM_CONTINUOUS" in {w["code"] for w in result["warnings"]}


def test_invariance_tests_the_measurement_model_only(
    worker: RWorker, complete: pd.DataFrame
) -> None:
    constructs = [COMP, LIKE, CUSL]
    groups = {"variable": "servicetype", "levels": ["1", "2"]}
    paths = [{"from": "COMP", "to": "CUSL"}, {"from": "LIKE", "to": "CUSL"}]
    with_paths = run_cb_invariance(worker, complete, _spec(constructs, paths, groups=groups))
    cfa = run_cb_invariance(worker, complete, _spec(constructs, [], groups=groups))
    assert _rows(with_paths, "cb_invariance")[0]["df"] == 48  # a path label made it 50
    assert with_paths["tables"]["cb_invariance"]["data"] == cfa["tables"]["cb_invariance"]["data"]


def test_invariance_group_column_with_blanks(worker: RWorker, complete: pd.DataFrame) -> None:
    data = complete.copy()
    data["g"] = data["servicetype"].astype(float)
    data.iloc[0, data.columns.get_loc("g")] = float("nan")
    spec = _spec([COMP, LIKE, CUSL], [], groups={"variable": "g", "levels": ["1", "2"]})
    assert run_cb_invariance(worker, data, spec)["n"] == len(data) - 1


def test_political_democracy_with_error_covariances(worker: RWorker) -> None:
    """Rosseel (2012) lavaan tutorial: PoliticalDemocracy with 6 residual covariances (ADR-047)."""
    df = pd.read_csv(HERE / "datasets" / "political_democracy.csv")
    spec = _spec(
        constructs=[
            {"id": "ind60", "indicators": ["x1", "x2", "x3"], "mode": "reflective"},
            {"id": "dem60", "indicators": ["y1", "y2", "y3", "y4"], "mode": "reflective"},
            {"id": "dem65", "indicators": ["y5", "y6", "y7", "y8"], "mode": "reflective"},
        ],
        paths=[
            {"from": "ind60", "to": "dem60"},
            {"from": "ind60", "to": "dem65"},
            {"from": "dem60", "to": "dem65"},
        ],
        covariances=[
            {"a": "y1", "b": "y5"},
            {"a": "y2", "b": "y4"},
            {"a": "y2", "b": "y6"},
            {"a": "y3", "b": "y7"},
            {"a": "y4", "b": "y8"},
            {"a": "y6", "b": "y8"},
        ],
    )
    result = run_cb_sem(worker, df, spec)
    fit = _fit(result)
    assert fit["df"] == 35
    assert fit["chisq"] == pytest.approx(38.125, abs=0.002)
    assert fit["cfi"] == pytest.approx(0.995, abs=0.001)
    covs = {(r["lhs"], r["rhs"]): r for r in _rows(result, "cb_covariances")}
    assert ("y1", "y5") in covs
    assert ("y6", "y8") in covs
    assert "i00" not in str(result["tables"]["cb_covariances"]["data"])


def test_second_order_cb_sem(worker: RWorker, complete: pd.DataFrame) -> None:
    """Second-order factor H =~ COMP + LIKE -> CUSL works in CB-SEM (W4.2)."""
    spec = _spec(
        constructs=[
            COMP,
            LIKE,
            CUSL,
            {"id": "H", "indicators": [], "higher_order": {"children": ["COMP", "LIKE"]}},
        ],
        paths=[{"from": "H", "to": "CUSL"}],
    )
    result = run_cb_sem(worker, complete, spec)
    loadings = {
        (r["indicator"], r["construct"]): r["std_all"] for r in _rows(result, "cb_loadings")
    }
    assert ("COMP", "H") in loadings
    assert ("LIKE", "H") in loadings
    assert loadings[("COMP", "H")] > 0.5
    paths = {(r["from"], r["to"]): r["std_all"] for r in _rows(result, "cb_paths")}
    assert ("H", "CUSL") in paths
    rel = {r["construct"]: r for r in _rows(result, "cb_reliability")}
    assert "COMP" in rel and "LIKE" in rel and "CUSL" in rel


@pytest.mark.parametrize("estimator", ["MLM", "GLS", "DWLS", "ULS", "WLS"])
def test_cb_additional_estimators_run(
    worker: RWorker, complete: pd.DataFrame, estimator: str
) -> None:
    model = _spec([COMP, LIKE, CUSL], [])
    result = run_cb_sem(worker, complete, model, CbSettings(estimator=estimator))
    assert _fit(result)["chisq"] > 0


def test_cb_std_lv_mimic_pairwise_and_bca_ci(
    worker: RWorker, corp_rep: pd.DataFrame, complete: pd.DataFrame
) -> None:
    model = _spec([COMP, LIKE, CUSL], [])
    res_std = run_cb_sem(
        worker, complete, model, CbSettings(estimator="ML", std_lv=True, mimic="Mplus")
    )
    assert res_std["settings"]["std_lv"] is True
    assert res_std["settings"]["mimic"] == "Mplus"
    assert res_std["settings"]["information"] == "default"
    # With std.lv=TRUE, the first indicator loading is free (se > 0) instead of fixed to 1.
    assert _rows(res_std, "cb_loadings")[0]["se"] > 0

    res_pw = run_cb_sem(
        worker, corp_rep, model, CbSettings(estimator="DWLS", missing="pairwise")
    )
    assert res_pw["run_info"]["missing"] == "pairwise"

    res_bca = run_cb_sem(
        worker,
        complete,
        model,
        CbSettings(se="bootstrap", bootstrap=50, boot_ci_type="bca.simple"),
    )
    for row in _rows(res_bca, "cb_paths")[:1]:
        assert row["ci_lo"] < row["est"] < row["ci_hi"]


def test_partial_invariance_and_latent_means(worker: RWorker, complete: pd.DataFrame) -> None:
    """Partial invariance frees specified parameters and reports latent mean differences (W4.3)."""
    spec = _spec(
        [COMP, LIKE, CUSL],
        [],
        groups={"variable": "servicetype", "levels": ["1", "2"]},
    )
    full = run_cb_invariance(worker, complete, spec)
    partial = run_cb_invariance(
        worker, complete, spec, CbSettings(group_partial=("COMP =~ comp_2", "comp_2 ~ 1"))
    )
    full_scalar = _rows(full, "cb_invariance")[2]
    part_scalar = _rows(partial, "cb_invariance")[2]
    assert part_scalar["df"] < full_scalar["df"]
    means = _rows(partial, "cb_latent_means")
    assert len(means) >= 6
    assert {r["group"] for r in means} == {"1", "2"}
    assert {r["construct"] for r in means} == {"COMP", "LIKE", "CUSL"}


def test_nested_cb_model_comparison_lrt(worker: RWorker, complete: pd.DataFrame) -> None:
    """lavTestLRT compares two nested CB-SEM models (W4.4)."""
    full = _spec()
    nested = _spec(paths=[p for p in PATHS if not (p["from"] == "COMP" and p["to"] == "CUSL")])
    res = run_cb_compare(worker, complete, full, nested)
    rows = _rows(res, "cb_lrt")
    assert len(rows) == 2
    assert rows[1]["df_diff"] == 1
    assert rows[1]["chisq_diff"] >= 0
    assert 0 <= rows[1]["p"] <= 1


def test_cb_moderation_indprod(worker: RWorker, complete: pd.DataFrame) -> None:
    """Latent interaction via semTools::indProd works in CB-SEM (W4.6)."""
    spec = _spec(
        constructs=[COMP, LIKE, CUSL],
        paths=[
            {"from": "COMP", "to": "CUSL"},
            {"from": "LIKE", "to": "CUSL"},
        ],
        moderations=[{"id": "M1", "moderator": "COMP", "path": ["LIKE", "CUSL"]}],
    )
    res = run_cb_sem(worker, complete, spec)
    paths = {(r["from"], r["to"]): r for r in _rows(res, "cb_paths")}
    assert ("LIKE x COMP", "CUSL") in paths
    loadings = {(r["indicator"], r["construct"]) for r in _rows(res, "cb_loadings")}
    assert ("like_1 x comp_1", "LIKE x COMP") in loadings


def test_parse_lavaan_via_r(worker: RWorker) -> None:
    """Parse constructs, paths, covariances, and second-order via lavParseModelString (W4.7)."""
    from sematrix.model.syntax import parse_lavaan_via_r

    spec = parse_lavaan_via_r(
        worker,
        """
        F =~ x1 + x2 + x3
        G =~ y1 + y2 + y3
        H =~ F + G
        K =~ z1 + z2
        K ~ H
        x1 ~~ x2
        """,
    )
    # A dimension of a second-order factor has no paths of its own (validate_cb).
    assert [c.id for c in spec.constructs] == ["F", "G", "H", "K"]
    assert spec.constructs[2].higher_order is not None
    assert spec.constructs[2].higher_order.children == ("F", "G")
    assert len(spec.covariances) == 1
    assert spec.covariances[0].a == "x1" and spec.covariances[0].b == "x2"
