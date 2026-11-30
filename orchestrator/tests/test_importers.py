"""CSV import: delimiter and decimal detection, missing markers, error codes. No R needed."""

from __future__ import annotations

from pathlib import Path

import pytest

from sematrix.data.importers import detect_decimal, detect_delimiter, import_csv
from sematrix.errors import DataError


def write(tmp_path: Path, text: str, name: str = "data.csv") -> Path:
    path = tmp_path / name
    path.write_text(text, encoding="utf-8")
    return path


def test_comma_file_with_missing_markers(tmp_path: Path) -> None:
    dataset = import_csv(
        write(tmp_path, "a,b,nama\n1,2.5,x\n-99,3.5,y\n3,,z\n"), missing_markers=[-99]
    )
    assert dataset.meta["rows"] == 3
    assert dataset.meta["options"] == {"delimiter": ",", "decimal": ".", "missing_markers": ["-99"]}
    columns = {c["name"]: c for c in dataset.meta["columns"]}
    assert columns["a"] == {"name": "a", "type": "numeric", "kind": "category", "missing": 1}
    assert columns["b"]["missing"] == 1 and columns["nama"]["type"] == "text"
    assert dataset.frame["b"].tolist()[:2] == [2.5, 3.5]


def test_indonesian_excel_csv(tmp_path: Path) -> None:
    dataset = import_csv(write(tmp_path, "KP 1;KP 2\n1,5;2\n3,25;4\n"))
    assert dataset.meta["options"]["delimiter"] == ";"
    assert dataset.meta["options"]["decimal"] == ","
    assert dataset.frame["KP 1"].tolist() == [1.5, 3.25]


def test_detection_helpers() -> None:
    assert detect_delimiter("a\tb\tc\n1\t2\t3\n") == "\t"
    assert detect_decimal("a;b\n1,5;2\n", ";") == ","
    assert detect_decimal("a,b\n1,5\n", ",") == "."
    assert detect_decimal("a;b\n1.5;2\n", ";") == "."


def test_same_content_and_options_give_same_id(tmp_path: Path) -> None:
    first = import_csv(write(tmp_path, "a,b\n1,2\n", "one.csv"))
    second = import_csv(write(tmp_path, "a,b\n1,2\n", "two.csv"))
    other = import_csv(write(tmp_path, "a,b\n1,2\n", "three.csv"), missing_markers=[1])
    assert first.id == second.id != other.id


def test_errors_have_stable_codes(tmp_path: Path) -> None:
    with pytest.raises(DataError) as missing:
        import_csv(tmp_path / "nope.csv")
    assert missing.value.code == "DATA_FILE_NOT_FOUND"
    with pytest.raises(DataError) as duplicate:
        import_csv(write(tmp_path, "a, a ,b\n1,2,3\n"))
    assert duplicate.value.code == "DATA_DUPLICATE_COLUMN"
