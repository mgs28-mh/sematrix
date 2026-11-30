"""Regressions found by the review of W4/W5 (ADR-055).

Expected values come from calling lavaan 0.7-3, semTools 0.5-10 and seminr 2.6.0 directly on
corp_rep (complete cases, n = 336, unless a test says otherwise).
"""

from __future__ import annotations

from typing import Any

import pandas as pd
import pytest

from sematrix import analysis
from sematrix.errors import SematrixError
from sematrix.jobs.rworker_client import RWorker
from sematrix.model.spec import ModelSpec
from sematrix.model.syntax import parse_lavaan_via_r
from sematrix.settings import CbSettings, PredictSettings


def _construct(name: str, prefix: str, n: int = 3) -> dict[str, Any]:
    items = [f"{prefix}_{i}" for i in range(1, n + 1)]
    return {"id": name, "indicators": items, "mode": "reflective"}


COMP = _construct("COMP", "comp")
LIKE = _construct("LIKE", "like")
CUSL = _construct("CUSL", "cusl")
CUSA = {"id": "CUSA", "indicators": ["cusa"], "mode": "single_item"}
SECOND = {"id": "H", "indicators": [], "higher_order": {"children": ["COMP", "LIKE", "CUSL"]}}
GROUPS = {"variable": "servicetype", "levels": ["1", "2"]}


def _path(source: str, target: str) -> dict[str, str]:
    return {"from": source, "to": target}


def _spec(constructs: list[dict[str, Any]], *paths: dict[str, str], **more: Any) -> ModelSpec:
    return ModelSpec.from_dict({"constructs": constructs, "paths": list(paths), **more})


def _moderated(*extra: dict[str, str], method: str = "two_stage", **more: Any) -> ModelSpec:
    constructs = [COMP, LIKE, CUSA, *([CUSL] if extra else [])]
    moderation = {"id": "M1", "moderator": "COMP", "path": ["LIKE", "CUSA"], "method": method}
    paths = [_path("COMP", "CUSA"), _path("LIKE", "CUSA"), *extra]
    return _spec(constructs, *paths, moderations=[moderation], **more)


def _rows(result: dict[str, Any], table: str) -> list[dict[str, Any]]:
    tbl = result["tables"][table]
    return [dict(zip(tbl["columns"], row, strict=True)) for row in tbl["data"]]


def _code(call: Any) -> str:
    with pytest.raises(SematrixError) as caught:
        call()
    return caught.value.code


@pytest.fixture(scope="module")
def complete(corp_rep: pd.DataFrame) -> pd.DataFrame:
    return corp_rep.dropna().copy()


def test_mlr_keeps_huber_white_se(worker: RWorker, complete: pd.DataFrame) -> None:
    model = _spec([COMP, LIKE])
    result = analysis.run_cb_sem(worker, complete, model, CbSettings(estimator="MLR"))
    se = [r["se"] for r in _rows(result, "cb_loadings")]
    expected = [0, 0.14521694, 0.14941652, 0, 0.086085685, 0.09342663]
    assert se == pytest.approx(expected, abs=1e-5)  # se = "robust" gave the robust.sem ones


@pytest.mark.parametrize("first_row_group", [1, 2])
def test_latent_means_carry_the_right_group(
    worker: RWorker, complete: pd.DataFrame, first_row_group: int
) -> None:
    data = complete.sort_values("servicetype", ascending=first_row_group == 1)
    result = analysis.run_cb_invariance(worker, data, _spec([COMP, LIKE, CUSL], groups=GROUPS))
    means = {(r["group"], r["construct"]): r["est"] for r in _rows(result, "cb_latent_means")}
    assert means["1", "COMP"] == 0
    assert means["2", "COMP"] == pytest.approx(-0.062413533, abs=1e-5)
    assert means["2", "LIKE"] == pytest.approx(0.069680302, abs=1e-5)
    assert means["2", "CUSL"] == pytest.approx(0.14438345, abs=1e-5)


def test_second_order_reliability_is_that_of_the_first_order_cfa(
    worker: RWorker, complete: pd.DataFrame
) -> None:
    result = analysis.run_cb_sem(worker, complete, _spec([COMP, LIKE, CUSL, SECOND]))
    cr = {r["construct"]: r["cr"] for r in _rows(result, "cb_reliability")}
    assert cr["COMP"] == pytest.approx(0.78993835, abs=1e-4)  # was 0.397
    assert cr["LIKE"] == pytest.approx(0.82558693, abs=1e-4)
    assert cr["CUSL"] == pytest.approx(0.85529062, abs=1e-4)


def test_second_order_scalar_step_is_identified(worker: RWorker, complete: pd.DataFrame) -> None:
    spec = _spec([COMP, LIKE, CUSL, SECOND], groups=GROUPS)
    result = analysis.run_cb_invariance(worker, complete, spec)
    scalar = _rows(result, "cb_invariance")[2]
    assert scalar["df"] == 64  # 61 left the first-order intercepts free: not identified
    assert scalar["chisq"] == pytest.approx(166.41937, abs=1e-3)
    means = {(r["group"], r["construct"]): r["est"] for r in _rows(result, "cb_latent_means")}
    assert means["2", "H"] == pytest.approx(0.036401692, abs=1e-4)


@pytest.mark.parametrize(
    ("entry", "code"),
    [
        ("COMP =~ no such column", "CB_PARTIAL_INVALID"),
        ("comp_2", "CB_PARTIAL_INVALID"),
        ("COMP =~ like_2", "CB_PARTIAL_INVALID"),
        ("COMP =~ comp_1", "CB_PARTIAL_MARKER"),
    ],
)
def test_partial_invariance_refuses_what_lavaan_would_ignore(
    worker: RWorker, complete: pd.DataFrame, entry: str, code: str
) -> None:
    spec = _spec([COMP, LIKE], groups=GROUPS)
    settings = CbSettings(group_partial=(entry,))
    assert _code(lambda: analysis.run_cb_invariance(worker, complete, spec, settings)) == code


def test_partial_invariance_takes_names_with_spaces(
    worker: RWorker, complete: pd.DataFrame
) -> None:
    data = complete.rename(columns={"comp_2": "comp dua"})
    renamed = {**COMP, "id": "Kompetensi inti", "indicators": ["comp_1", "comp dua", "comp_3"]}
    spec = _spec([renamed, LIKE], groups=GROUPS)
    full = analysis.run_cb_invariance(worker, data, spec)
    settings = CbSettings(group_partial=("Kompetensi inti =~ comp dua",))
    partial = analysis.run_cb_invariance(worker, data, spec, settings)
    assert _rows(partial, "cb_invariance")[1]["df"] == _rows(full, "cb_invariance")[1]["df"] - 1


def test_interaction_follows_the_product_indicator_model(
    worker: RWorker, complete: pd.DataFrame
) -> None:
    """All products: those sharing an item have correlated residuals (Little et al., 2006)."""
    result = analysis.run_cb_sem(worker, complete, _moderated())
    fit = {r["measure"]: r["value"] for r in _rows(result, "cb_fit_measures")}
    assert fit["df"] == 81
    assert fit["chisq"] == pytest.approx(190.84394, abs=0.01)  # 951.9 without them
    path = next(r for r in _rows(result, "cb_paths") if r["from"] == "LIKE x COMP")
    assert path["est"] == pytest.approx(0.077104026, abs=1e-4)


def test_interaction_with_single_item_is_identified(
    worker: RWorker, complete: pd.DataFrame
) -> None:
    """K10 / ADR-056: single-item constructs have zero residual variance, so products sharing
    only a single item must not get residual covariances (and single-product factors cannot)."""
    qual = {"id": "QUAL", "indicators": ["qual_1", "qual_2", "qual_3"], "mode": "reflective"}
    attr_single = {"id": "ATTR", "indicators": ["attr_global"], "mode": "single_item"}
    cases = [
        # multi x single
        ([COMP, CUSA, CUSL], [_path("COMP", "CUSL"), _path("CUSA", "CUSL")], [
            {"id": "M1", "moderator": "CUSA", "path": ["COMP", "CUSL"]},
        ]),
        # single x single
        ([CUSA, attr_single, CUSL], [_path("CUSA", "CUSL"), _path("ATTR", "CUSL")], [
            {"id": "M1", "moderator": "ATTR", "path": ["CUSA", "CUSL"]},
        ]),
        # two moderations sharing a multi-indicator moderator
        (
            [COMP, LIKE, qual, CUSL],
            [_path("COMP", "CUSL"), _path("LIKE", "CUSL"), _path("QUAL", "CUSL")],
            [
                {"id": "M1", "moderator": "COMP", "path": ["LIKE", "CUSL"]},
                {"id": "M2", "moderator": "COMP", "path": ["QUAL", "CUSL"]},
            ],
        ),
        # two moderations, one involving a single-item construct
        (
            [COMP, LIKE, CUSA, CUSL],
            [_path("COMP", "CUSL"), _path("LIKE", "CUSL"), _path("CUSA", "CUSL")],
            [
                {"id": "M1", "moderator": "COMP", "path": ["LIKE", "CUSL"]},
                {"id": "M2", "moderator": "COMP", "path": ["CUSA", "CUSL"]},
            ],
        ),
    ]
    for constructs, paths, mods in cases:
        res = analysis.run_cb_sem(
            worker, complete, _spec(constructs, *paths, moderations=mods)
        )
        assert res["converged"] is True
        assert _rows(res, "cb_fit_measures")[0]["value"] > 0


def test_orthogonal_interaction_is_uncorrelated_with_its_parts(
    worker: RWorker, complete: pd.DataFrame
) -> None:
    result = analysis.run_cb_sem(worker, complete, _moderated(method="orthogonal"))
    cov = {frozenset((r["lhs"], r["rhs"])): r["est"] for r in _rows(result, "cb_covariances")}
    assert cov[frozenset(("LIKE x COMP", "LIKE"))] == 0
    assert cov[frozenset(("LIKE x COMP", "COMP"))] == 0


def test_interaction_with_a_path_below_it(worker: RWorker, complete: pd.DataFrame) -> None:
    result = analysis.run_cb_sem(worker, complete, _moderated(_path("CUSA", "CUSL")))
    routes = {r["route"] for r in _rows(result, "cb_defined")}
    assert "LIKE -> CUSA -> CUSL" in routes
    assert not any(" x " in route for route in routes)


def test_interaction_is_refused_where_it_cannot_be_fitted(
    worker: RWorker, complete: pd.DataFrame
) -> None:
    model = _moderated()
    plain = _spec([COMP, LIKE, CUSA], _path("COMP", "CUSA"), _path("LIKE", "CUSA"))
    grouped = _moderated(groups=GROUPS)
    ordinal = CbSettings(estimator="WLSMV", ordered=True)
    run = _code(lambda: analysis.run_cb_sem(worker, complete, model, ordinal))
    assert run == "CB_MODERATION_ORDINAL"
    compared = _code(lambda: analysis.run_cb_compare(worker, complete, plain, model))
    assert compared == "MODEL_CB_MODERATION"
    invariance = _code(lambda: analysis.run_cb_invariance(worker, complete, grouped))
    assert invariance == "MODEL_CB_MODERATION"


def test_compare_names_each_model_whatever_the_df_order(
    worker: RWorker, complete: pd.DataFrame
) -> None:
    small = _spec([COMP, LIKE])
    big = _spec([COMP, LIKE], covariances=[{"a": "comp_1", "b": "comp_2"}])
    for first, second, df_first in ((small, big, 8), (big, small, 7)):
        result = analysis.run_cb_compare(worker, complete, first, second)
        by_model = {r["model"]: r for r in _rows(result, "cb_lrt")}
        assert by_model["model_1"]["df"] == df_first
        assert by_model["model_2"]["df"] == 15 - df_first


def test_compare_refuses_models_without_a_valid_difference_test(
    worker: RWorker, complete: pd.DataFrame
) -> None:
    both = _spec([COMP, LIKE])
    freed = _spec([COMP, LIKE], covariances=[{"a": "comp_1", "b": "comp_2"}])
    moved = _spec(
        [
            {**COMP, "indicators": [*COMP["indicators"], "like_1"]},
            {**LIKE, "indicators": ["like_2", "like_3"]},
        ]
    )

    def compare(first: ModelSpec, second: ModelSpec) -> str:
        return _code(lambda: analysis.run_cb_compare(worker, complete, first, second))

    assert compare(both, _spec([COMP])) == "CB_COMPARE_VARIABLES"
    assert compare(both, both) == "CB_COMPARE_SAME_DF"
    assert compare(freed, moved) == "CB_NOT_NESTED"


@pytest.mark.parametrize(
    "line",
    [
        "x1 ~~ 0*x2",
        "x1 ~~ x1",
        "ab := 1 + 1",
        "a == 0",
        "a > 0",
        "F ~~ G",
        "x1 ~ 1",
        "H =~ F + x9",
        "G ~ x1",
        "H =~ 1*F + G",
        "H =~ start(0.5)*F + G",
        'efa("e")*H =~ y8 + y9',
    ],
)
def test_parser_drops_nothing_silently(worker: RWorker, line: str) -> None:
    text = f"F =~ x1 + x2 + x3\nG =~ y1 + y2 + y3\n{line}\n"
    assert _code(lambda: parse_lavaan_via_r(worker, text)) == "MODEL_SYNTAX_UNSUPPORTED"


def test_parser_never_shows_the_names_to_r(worker: RWorker) -> None:
    seen: list[dict[str, Any]] = []

    class Spy:
        def request(self, fn: str, args: dict[str, Any]) -> dict[str, Any]:
            seen.append(args)
            return worker.request(fn, args)

    text = "Kepuasan =~ puas1 + puas2 # catatan rahasia\nSetia =~ setia1 + setia2\nSetia ~ Kepuasan"
    spec = parse_lavaan_via_r(Spy(), text)  # type: ignore[arg-type]
    assert [c.id for c in spec.constructs] == ["Kepuasan", "Setia"]
    assert spec.paths[0].source == "Kepuasan"
    sent = str(seen).lower()
    assert "puas" not in sent and "setia" not in sent and "rahasia" not in sent


def test_predict_lv_reports_the_endogenous_constructs(
    worker: RWorker, complete: pd.DataFrame
) -> None:
    model = _spec([COMP, LIKE, CUSL], _path("COMP", "CUSL"), _path("LIKE", "CUSL"))
    settings = PredictSettings(folds=5, reps=2)
    result = analysis.run_pls_predict(worker, complete, model, predict=settings)
    rows = _rows(result, "predict_lv")
    assert [r["construct"] for r in rows] == ["CUSL"]  # the table was always empty
    assert 0 < rows[0]["q2_predict"] < 1
    # Standardized scores: RMSE^2 = (1 - Q2) (n - 1) / n.
    n = len(complete)
    assert rows[0]["rmse"] ** 2 == pytest.approx((1 - rows[0]["q2_predict"]) * (n - 1) / n)


def test_polychoric_takes_ten_point_scales(worker: RWorker, complete: pd.DataFrame) -> None:
    noise = [(i * 7) % 4 for i in range(len(complete))]
    columns = ("comp_1", "comp_2", "comp_3")
    data = pd.DataFrame({c: (complete[c] + noise).clip(upper=10) for c in columns})
    result = analysis.run_describe(worker, data)
    assert len(result["tables"]["indicator_correlations_polychoric"]["data"]) == 3


def test_mahalanobis_lists_only_outliers(worker: RWorker, corp_rep: pd.DataFrame) -> None:
    result = analysis.run_describe(worker, corp_rep, columns=["comp_1", "comp_2"])
    assert all(r["p"] < 0.001 for r in _rows(result, "mahalanobis"))


@pytest.mark.parametrize(("df", "n"), [(5, 1464), (100, 132)])
def test_power_sample_size_matches_semtools(worker: RWorker, df: int, n: int) -> None:
    assert worker.request("cb_power", {"df": df})["meta"]["min_n"] == n
