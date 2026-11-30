"""Interpretation rules, narrative, and exports must read tables that the catalog really has.

A rule or template that names a missing table is skipped silently, so these tests check the
names against the catalog instead of against hand-written sample results.
"""

from __future__ import annotations

import zipfile
from pathlib import Path
from typing import Any

import pandas as pd
import pytest
from openpyxl import load_workbook
from samples import sample_result as _sample_result

from sematrix.data.importers import import_data
from sematrix.errors import SematrixError
from sematrix.export import docx_export
from sematrix.export.xlsx_export import export_xlsx
from sematrix.interpret.engine import evaluate_result, load_profile
from sematrix.narrative.generator import generate_narrative
from sematrix.project import open_project
from sematrix.result.catalog import load_catalog
from sematrix.result.report_tables import KEY_TABLES

NARRATIVE_TABLES = [
    "outer_loadings",
    "reliability",
    "htmt",
    "r_squared",
    "predict_mv",
    "boot_path_coefficients",
    "path_coefficients",
]


@pytest.mark.parametrize("rule", load_profile("hair2022")["rules"], ids=lambda r: r["id"])
def test_rule_targets_a_catalog_table(rule: dict[str, object]) -> None:
    catalog = load_catalog()
    table = str(rule["table"])
    assert table in catalog, f"rule {rule['id']} reads unknown table {table}"
    tdef = catalog[table]
    if rule.get("kind") == "matrix":
        assert tdef.kind == "matrix", f"{table} is a {tdef.kind}, not a matrix"
    else:
        assert tdef.kind == "list", f"{table} is a matrix; mark the rule kind: matrix"
        assert rule.get("column") in tdef.columns, f"{table} has no column {rule.get('column')}"


def test_rule_ids_are_unique_and_cite_a_source() -> None:
    rules = load_profile("hair2022")["rules"]
    ids = [r["id"] for r in rules]
    assert len(ids) == len(set(ids))
    assert all(r.get("source") for r in rules)


@pytest.mark.parametrize("table", NARRATIVE_TABLES)
def test_narrative_tables_exist_in_catalog(table: str) -> None:
    assert table in load_catalog()


def test_docx_key_tables_exist_in_catalog() -> None:
    for group in KEY_TABLES:
        for name in group:
            assert name in load_catalog(), f"docx export reads unknown table {name}"


def test_interpret_covers_reliability_and_predict() -> None:
    out = evaluate_result(_sample_result())
    assert {f["rule_id"] for f in out["tables"]["reliability"]} == {
        "pls.alpha",
        "pls.rho_a",
        "pls.rho_c",
        "pls.ave",
    }
    assert [f["status"] for f in out["tables"]["predict_mv"]] == ["pass", "pass"]


def test_interpret_boundaries() -> None:
    """Hair et al. (2022): loading >= 0.708 passes; 0.40 <= loading < 0.708 warns."""
    res = _sample_result()
    res["tables"]["outer_loadings"]["data"] = [  # type: ignore[index]
        ["a", "X", 0.708],
        ["b", "X", 0.7079],
        ["c", "X", 0.40],
        ["d", "X", 0.3999],
        ["e", "X", float("nan")],
    ]
    found = evaluate_result(res)["tables"]["outer_loadings"]
    assert [f["status"] for f in found] == ["pass", "warn", "warn", "fail"]


def test_narrative_mentions_reliability_and_predict() -> None:
    text = generate_narrative([_sample_result()], language="id")["text"]
    assert "X: Cronbach's alpha = 0,820" in text
    assert "Q²predict pada rentang 0,120 hingga 0,310" in text
    assert "≥ 0,708" in text


def test_narrative_decimal_comma() -> None:
    text = generate_narrative([_sample_result()], language="id", decimal_sep=",")["text"]
    assert "0,820" in text and "0.820" not in text


def test_export_xlsx_one_sheet_per_table(tmp_path: Path) -> None:
    res = _sample_result()
    path = export_xlsx(tmp_path / "out" / "hasil.xlsx", [res])
    wb = load_workbook(path)
    assert set(wb.sheetnames) == set(res["tables"])  # type: ignore[arg-type]
    ws = wb["reliability"]
    assert ws["A1"].value == "Construct reliability and validity"
    assert [c.value for c in ws[3]] == ["construct", "alpha", "rho_a", "rho_c", "ave"]
    assert ws["B4"].value == pytest.approx(0.82)
    htmt = wb["htmt"]
    assert [c.value for c in htmt[3]] == [None, "X", "Y"]


def test_import_sav_with_missing_marker(tmp_path: Path) -> None:
    pyreadstat = pytest.importorskip("pyreadstat")
    sav = tmp_path / "survei.sav"
    pyreadstat.write_sav(pd.DataFrame({"x1": [1.0, 2.0, -99.0], "x2": [4.0, 5.0, 6.0]}), str(sav))
    ds = import_data(sav, missing_markers=["-99"])
    assert ds.meta["rows"] == 3
    assert [c["missing"] for c in ds.meta["columns"]] == [1, 0]


def test_import_xlsx_non_ascii_path(tmp_path: Path) -> None:
    folder = tmp_path / "Dàta Ñame"
    folder.mkdir()
    xlsx = folder / "kuesioner.xlsx"
    pd.DataFrame({"x1": [1, 2], "x2": [3, 4]}).to_excel(xlsx, index=False)
    assert import_data(xlsx).meta["rows"] == 2


def test_open_project_rejects_broken_file(tmp_path: Path) -> None:
    broken = tmp_path / "rusak.semproj"
    broken.write_bytes(b"not a zip")
    with pytest.raises(SematrixError) as exc:
        open_project(broken)
    assert exc.value.code == "DATA_PARSE_ERROR"

    no_manifest = tmp_path / "kosong.semproj"
    with zipfile.ZipFile(no_manifest, "w") as zf:
        zf.writestr("models/default.json", "{}")
    with pytest.raises(SematrixError):
        open_project(no_manifest)


def _boot_result(alpha: float, tails: int) -> dict[str, Any]:
    res = _sample_result()
    res["kind"] = "pls.bootstrap"
    res["settings"] = {"nboot": 5000, "alpha": alpha, "tails": tails}
    return res


def test_narrative_uses_bootstrap_alpha_and_tails() -> None:
    """Primer: p = 0.0001 is significant at any alpha; a p of 0.07 only at alpha = 0.10."""
    res = _boot_result(0.10, 1)
    res["tables"]["boot_path_coefficients"]["data"][0][6] = 0.07  # type: ignore[index]
    text_id = generate_narrative([res], language="id")["text"]
    assert "satu arah (one-tailed)" in text_id and "alpha = 0,10" in text_id
    assert "(signifikan)" in text_id
    strict = _boot_result(0.05, 2)
    strict["tables"]["boot_path_coefficients"]["data"][0][6] = 0.07  # type: ignore[index]
    text = generate_narrative([strict], language="en")["text"]
    assert "two-tailed" in text and "(not significant)" in text


def test_narrative_bands_match_rule_levels() -> None:
    """The named bands in the profile must start where the rule levels start."""
    profile = load_profile("hair2022")
    rules = {r["id"]: r for r in profile["rules"]}
    bands = profile["narrative"]

    def level(rule: str, status: str, key: str) -> float:
        return float(next(lv[key] for lv in rules[rule]["levels"] if lv["status"] == status))

    def start(name: str, label: str) -> float:
        b = next(b for b in bands[name] if b["label"] == label)
        return float(b.get("min", b.get("min_exclusive")))

    assert start("r2_bands", "moderate") == level("pls.r_squared", "pass", "min")
    assert start("r2_bands", "weak") == level("pls.r_squared", "warn", "min")
    assert start("f2_bands", "medium") == level("pls.f_squared", "pass", "min")
    assert start("f2_bands", "small") == level("pls.f_squared", "warn", "min")
    assert start("q2_bands", "small") == level("pls.q2_predict", "pass", "min_exclusive")


def test_band_and_threshold_formatting() -> None:
    from sematrix.export.format import format_threshold
    from sematrix.narrative.generator import band

    r2 = load_profile("hair2022")["narrative"]["r2_bands"]
    assert [band(v, r2) for v in (0.80, 0.75, 0.56, 0.30, 0.10)] == [
        "substantial",
        "substantial",
        "moderate",
        "weak",
        "very_weak",
    ]
    assert [format_threshold(v) for v in (0.708, 0.85, 0.7, 3.0, 5)] == [
        "0.708",
        "0.85",
        "0.70",
        "3",
        "5",
    ]
    assert format_threshold(0.85, ",") == "0,85"


def test_hypothesis_decisions_follow_direction() -> None:
    from sematrix.result.hypotheses import decide

    assert decide(0.01, 0.30, "positive", 0.05) == "supported"
    assert decide(0.01, -0.30, "positive", 0.05) == "not_supported"  # wrong sign
    assert decide(0.01, -0.30, "negative", 0.05) == "supported"
    assert decide(0.01, -0.30, "none", 0.05) == "supported"
    assert decide(0.07, 0.30, "positive", 0.05) == "not_supported"
    assert decide(0.07, 0.30, "positive", 0.10) == "supported"
    assert decide(None, 0.30, "positive", 0.05) == "not_available"


def test_hypothesis_table_and_narrative_sections() -> None:
    from sematrix.model.spec import ModelSpec
    from sematrix.result.hypotheses import hypothesis_table

    res = _boot_result(0.05, 2)
    spec = ModelSpec.from_dict(
        {
            "constructs": [
                {"id": "X", "indicators": ["x1", "x2", "x3"]},
                {"id": "Y", "indicators": ["y1", "y2"]},
            ],
            "paths": [{"from": "X", "to": "Y"}],
            "hypotheses": [
                {"id": "H1", "type": "direct", "path": ["X", "Y"], "direction": "positive"},
                {"id": "H2", "type": "direct", "path": ["X", "Y"], "direction": "negative"},
            ],
        }
    )
    table = hypothesis_table(res, spec)
    assert table is not None
    decisions = {row[0]: row[-1] for row in table["data"]}
    assert decisions == {"H1": "supported", "H2": "not_supported"}
    res["tables"]["hypothesis_tests"] = table
    res["tables"]["mediation_analysis"] = {
        "kind": "list",
        "columns": ["route", "from", "to", "indirect", "indirect_p", "direct", "direct_p", "type"],
        "data": [["X -> M -> Y", "X", "Y", 0.12, 0.01, None, None, "indirect_only"]],
        "meta": {},
    }
    text = generate_narrative([res], language="id")["text"]
    assert "H1 (X -> Y, arah positif)" in text and "Hipotesis diterima." in text
    assert "Hipotesis ditolak." in text
    assert "mediasi penuh (indirect-only)" in text and "tanpa jalur langsung" in text
    assert "Zhao, X." in text


def test_docx_has_apa_tables(tmp_path: Path) -> None:
    from docx import Document

    res = _boot_result(0.05, 2)
    boot = res["tables"]["boot_path_coefficients"]  # type: ignore[index]
    boot["columns"] = [*boot["columns"], "ci_lo", "ci_hi"]
    boot["data"] = [[*row, 0.35, 0.66] for row in boot["data"]]
    path = docx_export.export_docx(tmp_path / "bab4.docx", "Bab IV", "1. Evaluasi\nTeks.", [res])
    doc = Document(str(path))
    texts = [p.text for p in doc.paragraphs]
    assert "Tabel 1" in texts
    labels = [p for p in doc.paragraphs if p.text.startswith("Tabel ")]
    assert all(p.runs[0].bold for p in labels)
    captions = [doc.paragraphs[texts.index(p.text) + 1] for p in labels]
    assert all(c.runs[0].italic for c in captions)
    assert any(p.text.startswith("Catatan.") for p in doc.paragraphs)  # CI note under bootstrap
    xml = doc.tables[0]._tbl.xml
    assert "w:top" in xml and "w:bottom" in xml
    assert "w:left" not in xml and "w:right" not in xml  # APA: no vertical rules
    assert [h.style.name for h in doc.paragraphs if h.text == "1. Evaluasi"] == ["Heading 2"]


def test_narrative_respondent_profile() -> None:
    res = _sample_result()
    res["kind"] = "data.describe"
    res["tables"] = {
        "frequencies": {
            "kind": "list",
            "columns": ["variable", "category", "n", "share"],
            "data": [
                ["Gender", "L", 120, 0.6],
                ["Gender", "P", 79, 0.395],
                ["Gender", None, 1, 0.005],
            ],
            "meta": {},
        },
        "descriptives": {
            "kind": "list",
            "columns": [
                "indicator",
                "n",
                "missing",
                "mean",
                "median",
                "min",
                "max",
                "sd",
                "excess_kurtosis",
                "skewness",
                "cvm_p",
            ],
            "data": [["x1", 200, 0, 4.1, 4, 1, 5, 0.9, -0.2, -0.5, 0.01]],
            "meta": {},
        },
    }
    text = generate_narrative([res], language="id")["text"]
    expected = (
        "Karakteristik responden berdasarkan Gender: "
        "L 120 (60,0%); P 79 (39,5%); tidak menjawab 1 (0,5%)."
    )
    assert expected in text


def test_rule_where_limits_rows() -> None:
    res = _sample_result()
    res["tables"]["model_fit"] = {  # type: ignore[index]
        "kind": "list",
        "columns": ["measure", "saturated", "estimated"],
        "data": [["SRMR", 0.05, 0.07], ["d_ULS", 0.5, 0.9], ["NFI", None, 0.8]],
        "meta": {},
    }
    found = evaluate_result(res)["tables"]["model_fit"]
    assert [(f["key"], f["status"]) for f in found] == [("SRMR -> 0.05", "pass")]


def test_verified_tables_are_the_ones_with_literature_tests() -> None:
    """ADR-030: "verified_smartpls" only where validation/ compares with printed SmartPLS numbers.
    Adding a table here needs such a test first."""
    verified = {n for n, t in load_catalog().items() if t.status == "verified_smartpls"}
    assert verified == {
        "path_coefficients",
        "r_squared",
        "outer_loadings",
        "reliability",
        "htmt",
        "fornell_larcker",
        "outer_weights",
        "vif_outer",
        "effects_indirect_total",
        "f_squared",
        "model_selection",
        "specific_indirect",
        "boot_path_coefficients",
        "boot_effects_indirect_total",
        "boot_specific_indirect",
        "mediation_analysis",
        "effects_total",  # validation/test_literature_extra.py
        "vif_inner",
        "redundancy_analysis",
    }
    assert {t.status for t in load_catalog().values()} <= {"verified_smartpls", "r_only"}
    assert all(t.status_note for t in load_catalog().values() if t.status == "verified_smartpls")


def test_invariance_and_compare_appear_in_narrative_and_tables() -> None:
    from sematrix.narrative.generator import generate_narrative
    from sematrix.result.report_tables import report_tables

    inv = {
        "result_id": "r_inv",
        "kind": "cb.invariance",
        "settings": {"estimator": "ML"},
        "tables": {
            "cb_invariance": {
                "kind": "list",
                "columns": [
                    "step", "chisq", "df", "cfi", "rmsea", "srmr",
                    "delta_cfi", "delta_chisq", "delta_df", "delta_p",
                ],
                "data": [
                    ["Configural", 50.0, 24, 0.96, 0.05, 0.04, None, None, None, None],
                    ["Metric", 58.0, 30, 0.955, 0.05, 0.045, -0.005, 8.0, 6, 0.24],
                ],
            },
            "cb_latent_means": {
                "kind": "list",
                "columns": ["group", "construct", "est", "se", "z", "p"],
                "data": [["2", "COMP", 0.15, 0.08, 1.87, 0.061]],
            },
        },
    }
    cmp_res = {
        "result_id": "r_cmp",
        "kind": "cb.compare",
        "settings": {"estimator": "ML"},
        "tables": {
            "cb_lrt": {
                "kind": "list",
                "columns": ["model", "df", "aic", "bic", "chisq", "chisq_diff", "df_diff", "p"],
                "data": [
                    ["Model 1", 30, 1000.0, 1050.0, 40.0, None, None, None],
                    ["Model 2", 31, 1004.0, 1051.0, 46.0, 6.0, 1, 0.014],
                ],
            }
        },
    }
    tables = [name for name, _t, _rid in report_tables([inv, cmp_res])]
    assert "cb_invariance" in tables
    assert "cb_latent_means" in tables
    assert "cb_lrt" in tables
    draft = generate_narrative([inv, cmp_res], language="id")
    assert "Configural" in draft["text"]
    assert "Model 2" in draft["text"]
    assert any(s["table"] == "cb_invariance" for s in draft["spans"])
    assert any(s["table"] == "cb_lrt" for s in draft["spans"])


def test_report_tables_includes_cb_covariances() -> None:
    from sematrix.result.report_tables import report_tables

    cb_res = {
        "result_id": "r_cb",
        "kind": "cb.run",
        "tables": {
            "cb_covariances": {
                "kind": "list",
                "columns": [
                    "lhs",
                    "rhs",
                    "est",
                    "se",
                    "z",
                    "p",
                    "std_all",
                    "ci_lo",
                    "ci_hi",
                    "std_lv",
                    "se_lv",
                ],
                "data": [["x1", "x2", 0.25, 0.05, 5.0, 0.0, 0.30, 0.15, 0.35, 0.25, 0.05]],
            }
        },
    }
    assert [name for name, _t, _rid in report_tables([cb_res])] == ["cb_covariances"]
