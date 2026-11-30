"""Team profile: thresholds, default settings, seed and update folder (docs/08, docs/13, W5.2).

The active profile is `team-profile.json` in SEMATRIX_CONFIG, else in %APPDATA%\\SEMatrix. It
travels between team members as `team-profile.zip` holding one `profile.json`.

Thresholds change interpretation and wording only. They never change a computed number, and a
changed threshold is never credited to the literature: its source becomes the profile's name.
"""

from __future__ import annotations

import copy
import hashlib
import json
import math
import os
import zipfile
from pathlib import Path
from typing import Any

from sematrix.errors import SematrixError

FORMAT_VERSION = 1
FILE_NAME = "team-profile.json"
ARCHIVE_ENTRY = "profile.json"
MAX_BYTES = 64 * 1024
DEFAULT_NAME = "Standar tim"

# rule id -> (threshold text, the levels a key sets as (key, status, operator)).
RULE_LIMITS: dict[str, tuple[str, tuple[tuple[str, str, str], ...]]] = {
    "pls.outer_loading": (">= {loading_min:g}", (("loading_min", "pass", "min"),)),
    **{
        rule: (
            "{rel_min:g} - {rel_max:g}",
            (
                ("rel_min", "pass", "min"),
                ("rel_max", "pass", "max"),
                ("rel_max", "warn", "min_exclusive"),
            ),
        )
        for rule in ("pls.alpha", "pls.rho_a", "pls.rho_c")
    },
    "cb.cr": (">= {rel_min:g}", (("rel_min", "pass", "min"),)),
    **{rule: (">= {ave_min:g}", (("ave_min", "pass", "min"),)) for rule in ("pls.ave", "cb.ave")},
    **{
        rule: (
            "< {htmt_strict:g} / < {htmt_liberal:g}",
            (
                ("htmt_strict", "pass", "max_exclusive"),
                ("htmt_liberal", "warn", "max_exclusive"),
            ),
        )
        for rule in ("pls.htmt", "cb.htmt")
    },
    **{
        rule: (
            "< {vif_ideal:g} / < {vif_max:g}",
            (("vif_ideal", "pass", "max_exclusive"), ("vif_max", "warn", "max_exclusive")),
        )
        for rule in ("pls.vif_inner", "pls.vif_outer")
    },
    "pls.srmr": ("< {srmr_max:g}", (("srmr_max", "pass", "max_exclusive"),)),
    "cb.loading": (">= {cb_loading_min:g}", (("cb_loading_min", "pass", "min"),)),
    **{
        rule: (
            ">= {cfi_good:g} (>= {cfi_acceptable:g})",
            (("cfi_good", "pass", "min"), ("cfi_acceptable", "warn", "min")),
        )
        for rule in ("cb.cfi", "cb.tli")
    },
    "cb.rmsea": (
        "<= {rmsea_good:g} (<= {rmsea_acceptable:g})",
        (("rmsea_good", "pass", "max"), ("rmsea_acceptable", "warn", "max")),
    ),
    "cb.srmr": ("<= {cb_srmr_max:g}", (("cb_srmr_max", "pass", "max"),)),
}
THRESHOLD_KEYS = tuple(
    dict.fromkeys(key for _, limits in RULE_LIMITS.values() for key, _, _ in limits)
)
# (lower key, higher key): the first may not exceed the second.
ORDERED = (
    ("rel_min", "rel_max"),
    ("htmt_strict", "htmt_liberal"),
    ("vif_ideal", "vif_max"),
    ("cfi_acceptable", "cfi_good"),
    ("rmsea_good", "rmsea_acceptable"),
)

# The choices of the Hitung dialog.
CHOICES: dict[str, tuple[Any, ...]] = {
    "weighting": ("path", "factor"),
    "missing": ("mean_replacement", "casewise"),
    "stop": (1e-5, 1e-6, 1e-7),
    "ci": ("percentile", "bca"),
    "tails": (1, 2),
    "alpha": (0.01, 0.05, 0.1),
}
INTEGERS: dict[str, tuple[int, int]] = {
    "max_iter": (1, 100_000),
    "nboot": (100, 50_000),
    "seed": (0, 2_000_000_000),
    "folds": (2, 100),
    "reps": (1, 100),
    "cb_nboot": (100, 50_000),
}


def empty_profile() -> dict[str, Any]:
    return {
        "format_version": FORMAT_VERSION,
        "name": DEFAULT_NAME,
        "thresholds": {},
        "defaults": {},
        "update_dir": "",
        "job_timeout_minutes": None,
    }


def config_dir() -> Path:
    override = os.environ.get("SEMATRIX_CONFIG")
    if override:
        return Path(override)
    appdata = os.environ.get("APPDATA")
    base = Path(appdata) if appdata else Path.home() / "AppData" / "Roaming"
    return base / "SEMatrix"


def _invalid(field: str, reason: str) -> SematrixError:
    return SematrixError("PROFILE_INVALID", f"{field}: {reason}")


def standard_thresholds() -> dict[str, float]:
    """Each key's value in the built-in rules (hair2022.yaml)."""
    from sematrix.interpret.engine import load_profile

    rules = {rule["id"]: rule for rule in load_profile()["rules"]}
    found: dict[str, float] = {}
    for rule_id, (_, limits) in RULE_LIMITS.items():
        for key, status, op in limits:
            if key not in found:
                level = next(
                    x for x in rules[rule_id]["levels"] if x["status"] == status and op in x
                )
                found[key] = float(level[op])
    return found


def validate_team_profile(raw: Any) -> dict[str, Any]:
    """The profile in full, or PROFILE_INVALID naming the field. Unknown fields are refused."""
    if not isinstance(raw, dict):
        raise _invalid("profile", "must be an object")
    out = empty_profile()
    for field in raw:
        if field not in out:
            raise _invalid(str(field), "unknown field")
    if raw.get("format_version", FORMAT_VERSION) != FORMAT_VERSION:
        raise _invalid("format_version", f"only {FORMAT_VERSION} is supported")

    name = raw.get("name", DEFAULT_NAME)
    if not isinstance(name, str) or len(name.strip()) > 80 or not name.isprintable():
        raise _invalid("name", "up to 80 printable characters")
    out["name"] = name.strip() or DEFAULT_NAME

    thresholds = raw.get("thresholds", {})
    if not isinstance(thresholds, dict):
        raise _invalid("thresholds", "must be an object")
    standard = standard_thresholds()
    for key, value in thresholds.items():
        field = f"thresholds.{key}"
        if key not in standard:
            raise _invalid(field, "unknown threshold")
        if (
            isinstance(value, bool)
            or not isinstance(value, int | float)
            or not math.isfinite(value)
        ):
            raise _invalid(field, "must be a number")
        low, high = (1.0, 100.0) if key.startswith("vif_") else (0.0, 1.0)
        if not low < value <= high:
            raise _invalid(field, f"must be above {low:g} and at most {high:g}")
        if not math.isclose(value, standard[key]):
            out["thresholds"][key] = float(value)
    effective = {**standard, **out["thresholds"]}
    for lower, higher in ORDERED:
        if effective[lower] > effective[higher]:
            raise _invalid(f"thresholds.{lower}", f"must not exceed {higher}")

    defaults = raw.get("defaults", {})
    if not isinstance(defaults, dict):
        raise _invalid("defaults", "must be an object")
    for key, value in defaults.items():
        field = f"defaults.{key}"
        if key in CHOICES:
            if isinstance(value, bool) or value not in CHOICES[key]:
                raise _invalid(field, f"one of {', '.join(map(str, CHOICES[key]))}")
        elif key in INTEGERS:
            first, last = INTEGERS[key]
            if isinstance(value, bool) or not isinstance(value, int) or not first <= value <= last:
                raise _invalid(field, f"a whole number from {first} to {last}")
        else:
            raise _invalid(field, "unknown setting")
        out["defaults"][key] = value

    folder = raw.get("update_dir", "")
    if not isinstance(folder, str):
        raise _invalid("update_dir", "must be text")
    folder = folder.strip()
    # A local or shared folder: the app never uses the internet (CLAUDE.md principle 9).
    if folder and ("://" in folder or not Path(folder).is_absolute()):
        raise _invalid("update_dir", "a full folder path, not a web address")
    out["update_dir"] = folder

    minutes = raw.get("job_timeout_minutes")
    if minutes is not None and (
        isinstance(minutes, bool) or not isinstance(minutes, int) or not 1 <= minutes <= 1440
    ):
        raise _invalid("job_timeout_minutes", "a whole number from 1 to 1440")
    out["job_timeout_minutes"] = minutes
    return out


def _parse(data: bytes, where: str) -> dict[str, Any]:
    try:
        raw = json.loads(data.decode("utf-8-sig"))
    except json.JSONDecodeError as exc:
        raise _invalid(where, f"line {exc.lineno}: {exc.msg}") from exc
    except UnicodeDecodeError as exc:
        raise _invalid(where, "not UTF-8 text") from exc
    return validate_team_profile(raw)


def load_team_profile() -> tuple[dict[str, Any], str | None]:
    """The active profile, and why it was ignored when the file cannot be used."""
    path = config_dir() / FILE_NAME
    if not path.is_file():
        return empty_profile(), None
    try:
        return _parse(path.read_bytes(), FILE_NAME), None
    except SematrixError as exc:
        return empty_profile(), exc.message
    except OSError as exc:
        return empty_profile(), str(exc)


def save_team_profile(raw: Any) -> dict[str, Any]:
    profile = validate_team_profile(raw)
    folder = config_dir()
    folder.mkdir(parents=True, exist_ok=True)
    tmp = folder / f"{FILE_NAME}.tmp"
    tmp.write_text(json.dumps(profile, indent=2, ensure_ascii=False), encoding="utf-8")
    tmp.replace(folder / FILE_NAME)
    return profile


def export_team_profile(path: Path) -> Path:
    profile, error = load_team_profile()
    if error:
        raise SematrixError("PROFILE_INVALID", error)
    path.parent.mkdir(parents=True, exist_ok=True)
    with zipfile.ZipFile(path, "w", compression=zipfile.ZIP_DEFLATED) as zf:
        zf.writestr(ARCHIVE_ENTRY, json.dumps(profile, indent=2, ensure_ascii=False))
    return path


def import_team_profile(path: Path) -> dict[str, Any]:
    """Validate a team-profile.zip and make it active. An invalid one changes nothing."""
    try:
        with zipfile.ZipFile(path) as zf:
            if zf.getinfo(ARCHIVE_ENTRY).file_size > MAX_BYTES:
                raise _invalid(ARCHIVE_ENTRY, "file is too large")
            data = zf.read(ARCHIVE_ENTRY)
    except (OSError, KeyError, zipfile.BadZipFile) as exc:
        raise _invalid(path.name, "not a team-profile.zip") from exc
    return save_team_profile(_parse(data, ARCHIVE_ENTRY))


def thresholds_key(profile: dict[str, Any]) -> str:
    """Identifies what the profile changes in the text; empty for the built-in thresholds."""
    if not profile["thresholds"]:
        return ""
    text = json.dumps([profile["name"], profile["thresholds"]], sort_keys=True)
    return hashlib.sha1(text.encode("utf-8")).hexdigest()[:12]


def apply_thresholds(rules: dict[str, Any], team: dict[str, Any] | None) -> dict[str, Any]:
    """A copy of the rule profile with the team's thresholds; `changed` lists their keys."""
    if not team or not team.get("thresholds"):
        return rules
    changed: dict[str, float] = team["thresholds"]
    effective = {**standard_thresholds(), **changed}
    out = copy.deepcopy(rules)
    for rule in out["rules"]:
        text, limits = RULE_LIMITS.get(rule["id"], ("", ()))
        touched = False
        for key, status, op in limits:
            if key not in changed:
                continue
            level = next(x for x in rule["levels"] if x["status"] == status and op in x)
            level[op] = changed[key]
            touched = True
        if touched:
            rule["threshold"] = text.format(**effective)
            rule["source"] = team["name"]
    out["changed"] = sorted(changed)
    out["team_name"] = team["name"]
    return out


def configured_timeout() -> float | None:
    """The profile's job timeout in seconds, if it sets one."""
    minutes = load_team_profile()[0]["job_timeout_minutes"]
    return minutes * 60.0 if minutes else None
