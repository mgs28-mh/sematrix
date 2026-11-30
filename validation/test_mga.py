"""Multi-group analysis (MGA) and MICOM via cSEM (ADR-036, status r_only)."""

from __future__ import annotations

from pathlib import Path

import pandas as pd
import pytest

from sematrix.analysis import run_pls_mga
from sematrix.errors import DataError
from sematrix.jobs.rworker_client import RWorker
from sematrix.model.spec import ModelSpec
from sematrix.settings import BootstrapSettings

SPEC_MGA = {
    "constructs": [
        {"id": "COMP", "indicators": ["comp_1", "comp_2", "comp_3"]},
        {"id": "LIKE", "indicators": ["like_1", "like_2", "like_3"]},
        {"id": "CUSA", "indicators": ["cusa"], "mode": "single_item"},
        {"id": "CUSL", "indicators": ["cusl_1", "cusl_2", "cusl_3"]},
    ],
    "paths": [
        {"from": "COMP", "to": "CUSA"},
        {"from": "LIKE", "to": "CUSA"},
        {"from": "COMP", "to": "CUSL"},
        {"from": "LIKE", "to": "CUSL"},
        {"from": "CUSA", "to": "CUSL"},
    ],
    "groups": {"variable": "servicetype", "levels": ["1", "2"]},
}


def test_mga_and_micom_determinism_and_tables(
    worker: RWorker, corp_rep: pd.DataFrame, tmp_path: Path
) -> None:
    spec = ModelSpec.from_dict(SPEC_MGA)
    boot = BootstrapSettings(nboot=30, seed=1234)
    r1 = run_pls_mga(worker, corp_rep, spec, boot=boot, tmp_dir=tmp_path)
    r2 = run_pls_mga(worker, corp_rep, spec, boot=boot, tmp_dir=tmp_path)

    for tbl_name in ("mga_group_paths", "micom_step2", "micom_step3_mean", "micom_step3_var"):
        assert tbl_name in r1["tables"]
        assert r1["tables"][tbl_name]["data"] == r2["tables"][tbl_name]["data"]

    mga = r1["tables"]["mga_group_paths"]
    assert len(mga["data"]) == len(SPEC_MGA["paths"])
    # Original group level names ("1", "2") are restored from safe ids.
    assert mga["data"][0][0] == "1"
    assert mga["data"][0][1] == "2"

    s2 = r1["tables"]["micom_step2"]
    assert len(s2["data"]) == len(SPEC_MGA["constructs"])


def test_mga_rejects_small_group(worker: RWorker, corp_rep: pd.DataFrame, tmp_path: Path) -> None:
    df = corp_rep.copy()
    df["tiny_grp"] = ["A"] * 3 + ["B"] * (len(df) - 3)
    spec = ModelSpec.from_dict(
        {
            **SPEC_MGA,
            "groups": {"variable": "tiny_grp", "levels": ["A", "B"]},
        }
    )
    with pytest.raises(DataError) as exc:
        run_pls_mga(worker, df, spec, tmp_dir=tmp_path)
    assert exc.value.code == "DATA_GROUP_TOO_SMALL"
