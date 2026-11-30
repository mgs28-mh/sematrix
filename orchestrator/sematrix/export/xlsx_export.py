"""Export all result tables to an Excel workbook (.xlsx)."""

from __future__ import annotations

from pathlib import Path
from typing import Any

from openpyxl import Workbook
from openpyxl.styles import Font
from openpyxl.worksheet.worksheet import Worksheet


def _append(ws: Worksheet, values: list[Any]) -> None:
    """Add a row. Text stays text: openpyxl would store lavaan's "=~" as a broken formula."""
    ws.append(values)
    for cell in ws[ws.max_row]:
        if cell.data_type == "f":
            cell.data_type = "s"


def export_xlsx(path: Path, results: list[dict[str, Any]]) -> Path:
    """Write every table from the given AnalysisResults to separate worksheets."""
    wb = Workbook()
    default_ws = wb.active
    used_names: set[str] = set()

    for res in results:
        for name, tbl in res.get("tables", {}).items():
            if not isinstance(tbl, dict):
                continue
            sheet_name = name[:31]
            idx = 2
            while sheet_name in used_names:
                suffix = f"_{idx}"
                sheet_name = name[: 31 - len(suffix)] + suffix
                idx += 1
            used_names.add(sheet_name)

            ws = wb.create_sheet(title=sheet_name)
            meta = tbl.get("meta", {})
            ws.append([str(meta.get("title", name))])
            ws["A1"].font = Font(bold=True, size=12)
            ws.append([])

            if tbl.get("kind") == "matrix":
                headers = [""] + [str(c) for c in tbl.get("columns", [])]
                _append(ws, headers)
                index = tbl.get("index", [])
                for i, row in enumerate(tbl.get("data", [])):
                    label = index[i] if i < len(index) else str(i)
                    _append(ws, [label, *row])
            else:
                headers = [str(c) for c in tbl.get("columns", [])]
                _append(ws, headers)
                for row in tbl.get("data", []):
                    _append(ws, list(row))

            for cell in ws[3]:
                cell.font = Font(bold=True)

    if used_names and default_ws is not None:
        wb.remove(default_ws)

    path.parent.mkdir(parents=True, exist_ok=True)
    wb.save(str(path))
    return path
