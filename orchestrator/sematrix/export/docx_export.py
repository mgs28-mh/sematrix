"""Export the narrative and APA 7 tables to Microsoft Word (.docx) (docs/08).

APA 7 tables: bold "Table N", the title in italics on the next line, horizontal rules only
(above and below the header row and below the last row), numbers right-aligned, a note below.
All numbers go through export/format.py (ADR-021). Column labels follow SmartPLS (ADR-018).
"""

from __future__ import annotations

import re
from pathlib import Path
from typing import Any

from docx import Document
from docx.enum.table import WD_TABLE_ALIGNMENT
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Pt

from sematrix.export.format import format_num, format_pval
from sematrix.result.report_tables import report_results, report_tables

COLUMN_LABELS = {
    "indicator": "Indicator",
    "construct": "Construct",
    "from": "From",
    "to": "To",
    "value": "Value",
    "original": "O",
    "mean": "M",
    "stdev": "STDEV",
    "t": "T statistics",
    "p": "P values",
    "alpha": "Cronbach's alpha",
    "rho_a": "rho_A",
    "rho_c": "rho_C",
    "ave": "AVE",
    "r2": "R²",
    "r2_adj": "R² adjusted",
    "vif": "VIF",
    "hypothesis": "Hypothesis",
    "relation": "Relationship",
    "type": "Type",
    "direction": "Sign",
    "decision": "Decision",
    "route": "Route",
    "indirect": "Indirect effect",
    "indirect_p": "P (indirect)",
    "direct": "Direct effect",
    "direct_p": "P (direct)",
    "moderator": "Moderator",
    "iv": "IV",
    "dv": "DV",
    "level": "Moderator level",
    "slope": "Simple slope",
    "n": "N",
    "missing": "Missing",
    "median": "Median",
    "min": "Min",
    "max": "Max",
    "sd": "SD",
    "excess_kurtosis": "Excess kurtosis",
    "skewness": "Skewness",
    "cvm_p": "CvM p",
    "measure": "Measure",
    "est": "Estimate",
    "se": "SE",
    "z": "z",
    "std_all": "Standardized",
    "std_lv": "Std.lv",
    "se_lv": "SE (std.lv)",
    "cr": "CR (omega)",
    "effect": "Effect",
}
# Model Fit as AMOS names it (ADR-028). The screen uses the same names (lib/tables.ts).
FIT_LABELS = {
    "chisq": "CMIN",
    "df": "DF",
    "cmin_df": "CMIN/DF",
    "pvalue": "P",
    "pvalue_bollen_stine": "P (Bollen-Stine)",
    "cfi": "CFI",
    "tli": "TLI",
    "rmsea": "RMSEA",
    "rmsea.ci.lower": "RMSEA LO 90",
    "rmsea.ci.upper": "RMSEA HI 90",
    "pclose": "PCLOSE",
    "srmr": "SRMR",
    "gfi": "GFI",
    "agfi": "AGFI",
    "gfi_lavaan": "GFI (lavaan)",
    "aic": "AIC",
    "bic": "BIC",
    "nfi": "NFI",
}
FIT_P_MEASURES = {"pvalue", "pvalue_bollen_stine", "pclose"}
SKIP_NOTE = {"cb_loadings"}  # its CI columns are not printed
INTEGER_COLUMNS = {"n", "missing"}
P_COLUMNS = {"p", "indirect_p", "direct_p", "cvm_p"}
# Columns left out of the Word table (they are already in another column or the title).
SKIP = {
    "hypothesis_tests": {"type"},
    "mediation_analysis": {"from", "to"},
    # The std.lv (LISREL) columns stay on screen and in XLSX; the Word table follows AMOS.
    "cb_loadings": {"z", "ci_lo", "ci_hi", "std_lv", "se_lv"},
    "cb_paths": {"z", "std_lv", "se_lv"},
    "cb_covariances": {"std_lv", "se_lv"},
    "cb_defined": {"z", "std_lv", "se_lv"},
}

TEXT = {
    "id": {
        "table": "Tabel",
        "note": "Catatan.",
        "ci": "CI = interval kepercayaan bootstrap persentil",
        "cb_ci": "CI = interval kepercayaan 95% untuk estimasi tak terstandar.",
        "decision": {
            "supported": "Diterima",
            "not_supported": "Ditolak",
            "not_available": "Tidak dapat diuji",
        },
        "direction": {"positive": "Positif", "negative": "Negatif", "none": "Tanpa arah"},
        "type": {
            "complementary": "Mediasi parsial (complementary)",
            "competitive": "Mediasi parsial (competitive)",
            "indirect_only": "Mediasi penuh (indirect-only)",
            "direct_only": "Tidak ada mediasi (direct-only)",
            "no_effect": "Tidak ada mediasi (no effect)",
        },
        "level": {-1: "-1 SD", 0: "Rata-rata", 1: "+1 SD"},
    },
    "en": {
        "table": "Table",
        "note": "Note.",
        "ci": "CI = percentile bootstrap confidence interval",
        "cb_ci": "CI = 95% confidence interval of the unstandardized estimate.",
        "decision": {
            "supported": "Supported",
            "not_supported": "Not supported",
            "not_available": "Not available",
        },
        "direction": {"positive": "Positive", "negative": "Negative", "none": "Non-directional"},
        "type": {
            "complementary": "Partial mediation (complementary)",
            "competitive": "Partial mediation (competitive)",
            "indirect_only": "Full mediation (indirect-only)",
            "direct_only": "No mediation (direct-only)",
            "no_effect": "No mediation (no effect)",
        },
        "level": {-1: "-1 SD", 0: "Mean", 1: "+1 SD"},
    },
}

_HEADING = re.compile(
    r"^(\d+\.\s+\S.*|Analisis Moderasi|Moderation Analysis|Daftar Pustaka.*"
    r"|(CB-SEM )?Method References)$"
)


def _rule(cell: Any, edge: str, size: int = 8) -> None:
    """Horizontal border on one side of a cell (APA tables have no vertical lines)."""
    tc_pr = cell._tc.get_or_add_tcPr()
    borders = tc_pr.find(qn("w:tcBorders"))
    if borders is None:
        borders = OxmlElement("w:tcBorders")
        tc_pr.append(borders)
    element = OxmlElement(f"w:{edge}")
    element.set(qn("w:val"), "single")
    element.set(qn("w:sz"), str(size))
    element.set(qn("w:color"), "000000")
    borders.append(element)


def _cell_text(
    column: str, value: Any, lang: dict[str, Any], decimal_sep: str, apa_strict: bool
) -> str:
    if value is None:
        return ""
    if column in lang and isinstance(lang[column], dict):
        return str(lang[column].get(value, value))
    if isinstance(value, bool):
        return "✓" if value else "✗"
    if isinstance(value, int | float):
        if column in INTEGER_COLUMNS:
            return str(int(value))
        if column in P_COLUMNS:
            return format_pval(value, apa_strict=apa_strict, decimal_sep=decimal_sep)
        return format_num(value, 3, decimal_sep)
    return str(value)


def _table_content(
    name: str, tbl: dict[str, Any], lang: dict[str, Any], decimal_sep: str, apa_strict: bool
) -> tuple[list[str], list[list[str]]]:
    if tbl.get("kind") == "matrix":
        headers = [""] + [str(c) for c in tbl.get("columns", [])]
        index = tbl.get("index", [])
        rows = [
            [str(index[i]) if i < len(index) else str(i)]
            + [format_num(c, 3, decimal_sep) if isinstance(c, int | float) else "" for c in row]
            for i, row in enumerate(tbl.get("data", []))
        ]
        return headers, rows
    columns = [c for c in tbl.get("columns", []) if c not in SKIP.get(name, set())]
    positions = [tbl["columns"].index(c) for c in columns]
    if "ci_lo" in columns:
        headers = [COLUMN_LABELS.get(c, c) for c in columns]
        headers[columns.index("ci_lo")] = "CI lower"
        headers[columns.index("ci_hi")] = "CI upper"
    else:
        headers = [COLUMN_LABELS.get(c, c) for c in columns]
    if name == "cb_fit_measures":
        return headers, [_fit_row(row, lang, decimal_sep, apa_strict) for row in tbl["data"]]
    rows = [
        [
            _cell_text(c, row[pos], lang, decimal_sep, apa_strict)
            for c, pos in zip(columns, positions, strict=True)
        ]
        for row in tbl.get("data", [])
    ]
    return headers, rows


def _fit_row(row: list[Any], lang: dict[str, Any], decimal_sep: str, apa_strict: bool) -> list[str]:
    """A row of the fit table: df is a count, and the p values are p values."""
    measure = str(row[0])
    column = "n" if measure == "df" else "p" if measure in FIT_P_MEASURES else "value"
    value = _cell_text(column, row[1], lang, decimal_sep, apa_strict)
    return [FIT_LABELS.get(measure, measure), value]


def _apa_table(
    doc: Any,
    number: int,
    title: str,
    headers: list[str],
    rows: list[list[str]],
    lang: dict[str, Any],
    note: str | None,
) -> None:
    label = doc.add_paragraph()
    label.add_run(f"{lang['table']} {number}").bold = True
    caption = doc.add_paragraph()
    caption.add_run(title).italic = True
    table = doc.add_table(rows=1 + len(rows), cols=len(headers))
    table.alignment = WD_TABLE_ALIGNMENT.CENTER
    for j, h in enumerate(headers):
        cell = table.rows[0].cells[j]
        cell.text = h
        _rule(cell, "top")
        _rule(cell, "bottom")
    for i, row in enumerate(rows, 1):
        for j, val in enumerate(row):
            cell = table.rows[i].cells[j]
            cell.text = val
            if j > 0:
                cell.paragraphs[0].alignment = WD_ALIGN_PARAGRAPH.RIGHT
            if i == len(rows):
                _rule(cell, "bottom")
    if note:
        p = doc.add_paragraph()
        p.add_run(lang["note"]).italic = True
        p.add_run(f" {note}")
    doc.add_paragraph()


def export_docx(
    path: Path,
    title: str,
    narrative_text: str,
    results: list[dict[str, Any]],
    language: str = "id",
    decimal_sep: str = ".",
    apa_strict: bool = False,
) -> Path:
    """Write a DOCX document containing the narrative and APA 7 result tables."""
    lang = TEXT.get(language, TEXT["id"])
    doc = Document()
    style = doc.styles["Normal"]
    style.font.name = "Times New Roman"
    style.font.size = Pt(12)

    doc.add_heading(title, level=1)
    for line in (ln.strip() for ln in narrative_text.splitlines()):
        if not line:
            continue
        if _HEADING.match(line) and len(line) < 90:
            doc.add_heading(line, level=2)
        elif line.startswith("- "):
            doc.add_paragraph(line[2:], style="List Bullet")
        else:
            doc.add_paragraph(line)

    results = report_results(results)
    boot_settings: dict[str, Any] = {}
    for res in results:
        if res.get("kind") == "pls.bootstrap":
            boot_settings = dict(res.get("settings", {}))

    number = 0
    for name, tbl, _result_id in report_tables(results):
        headers, rows = _table_content(name, tbl, lang, decimal_sep, apa_strict)
        if not headers or not rows:
            continue
        number += 1
        note = None
        if name in ("cb_paths", "cb_defined"):
            note = str(lang["cb_ci"])
        elif name not in SKIP_NOTE and "ci_lo" in tbl.get("columns", []):
            alpha = float(boot_settings.get("alpha", 0.05))
            tails = int(boot_settings.get("tails", 2))
            level = format_num((1 - (2 * alpha if tails == 1 else alpha)) * 100, 0)
            note = f"{lang['ci']} ({level}%); n = {boot_settings.get('nboot', '?')} subsamples."
        _apa_table(
            doc, number, str(tbl.get("meta", {}).get("title", name)), headers, rows, lang, note
        )

    path.parent.mkdir(parents=True, exist_ok=True)
    doc.save(str(path))
    return path
