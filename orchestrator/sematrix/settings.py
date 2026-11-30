"""Analysis settings. Defaults mirror SmartPLS 4 and are always sent to R explicitly."""

from __future__ import annotations

from dataclasses import asdict, dataclass
from typing import Any, Literal

from sematrix.errors import SematrixError

Weighting = Literal["path", "factor"]
Missing = Literal["mean_replacement", "casewise"]


@dataclass(frozen=True)
class PlsSettings:
    weighting: Weighting = "path"
    max_iter: int = 3000
    stop: float = 1e-7
    missing: Missing = "mean_replacement"

    def __post_init__(self) -> None:
        if self.weighting not in ("path", "factor"):
            raise SematrixError("SETTING_INVALID", f"unknown weighting scheme: {self.weighting}")
        if self.missing not in ("mean_replacement", "casewise"):
            raise SematrixError("SETTING_INVALID", f"unknown missing treatment: {self.missing}")
        if self.max_iter < 1:
            raise SematrixError("SETTING_INVALID", "max_iter must be at least 1")
        if not 0 < self.stop < 1:
            raise SematrixError("SETTING_INVALID", "stop criterion must be between 0 and 1")

    def to_dict(self) -> dict[str, Any]:
        return asdict(self)


@dataclass(frozen=True)
class BootstrapSettings:
    """Bootstrapping, SmartPLS 4 defaults (ADR-014). The chunk split never changes numbers.

    ci="bca" adds the *_bca tables (BCa from boot::boot.ci on the same resamples, plus a jackknife
    of n extra fits); the percentile columns of the other tables stay as they are.
    """

    nboot: int = 5000
    seed: int = 1234
    ci: Literal["percentile", "bca"] = "percentile"
    tails: Literal[1, 2] = 2
    alpha: float = 0.05
    max_chunks: int = 5
    first_chunk: int = 500

    def __post_init__(self) -> None:
        if self.nboot < 2:
            raise SematrixError("SETTING_INVALID", "nboot must be at least 2")
        if self.ci not in ("percentile", "bca"):
            raise SematrixError("SETTING_INVALID", f"unknown confidence interval method: {self.ci}")
        if self.tails not in (1, 2):
            raise SematrixError("SETTING_INVALID", "tails must be 1 or 2")
        if not 0 < self.alpha < 0.5:
            raise SematrixError("SETTING_INVALID", "alpha must be between 0 and 0.5")
        if self.max_chunks < 1 or self.first_chunk < 1:
            raise SematrixError("SETTING_INVALID", "max_chunks and first_chunk must be at least 1")

    def to_dict(self) -> dict[str, Any]:
        return asdict(self)


@dataclass(frozen=True)
class PredictSettings:
    """PLSpredict, SmartPLS 4 defaults: 10 folds, 10 repetitions, fixed seed."""

    folds: int = 10
    reps: int = 10
    seed: int = 1234

    def __post_init__(self) -> None:
        if self.folds < 2:
            raise SematrixError("SETTING_INVALID", "folds must be at least 2")
        if self.reps < 1:
            raise SematrixError("SETTING_INVALID", "reps must be at least 1")

    def to_dict(self) -> dict[str, Any]:
        return asdict(self)


CbEstimator = Literal["ML", "MLR", "MLM", "GLS", "ULS", "WLS", "DWLS", "WLSMV"]
CbMissing = Literal["fiml", "listwise", "pairwise"]
CbSe = Literal["standard", "robust", "bootstrap"]
CbMimic = Literal["lavaan", "Mplus", "EQS"]
CbBootCi = Literal["perc", "bca.simple"]
CbInformation = Literal["default", "expected", "observed"]
CbLikelihood = Literal["normal", "wishart"]

CB_ESTIMATORS = ("ML", "MLR", "MLM", "GLS", "ULS", "WLS", "DWLS", "WLSMV")
CB_ROBUST_ESTIMATORS = ("MLR", "MLM", "WLSMV")


@dataclass(frozen=True)
class CbSettings:
    """CB-SEM settings via lavaan (docs/05-spec-cb-sem.md, ADR-028)."""

    estimator: CbEstimator = "ML"
    missing: CbMissing = "fiml"
    se: CbSe = "standard"
    bootstrap: int = 2000  # ADR-028
    bollen_stine: bool = False
    seed: int = 1234
    # Treat every indicator of the model as ordinal (lavaan `ordered =`, polychoric correlations).
    # Sent to R as the explicit indicator list or FALSE (docs/05 §2, ADR-039). Needs WLSMV/DWLS/ULS.
    ordered: bool = False
    mimic: CbMimic = "lavaan"
    std_lv: bool = False
    boot_ci_type: CbBootCi = "perc"
    information: CbInformation = "default"
    # ML likelihood: "normal" divides by N, "wishart" by N - 1 as LISREL does (lavaan `likelihood`).
    likelihood: CbLikelihood = "normal"
    # LISREL parameterization (ADR-057): exogenous latent variances fixed to 1, endogenous
    # constructs scaled by their first loading. Only cb.run uses it; invariance and model
    # comparison keep the marker (or std_lv) identification their tests need.
    lisrel: bool = False
    group_partial: tuple[str, ...] = ()

    def __post_init__(self) -> None:
        partial = self.group_partial
        if not isinstance(partial, list | tuple) or not all(isinstance(p, str) for p in partial):
            raise SematrixError("SETTING_INVALID", "group_partial must be a list of parameters")
        object.__setattr__(self, "group_partial", tuple(partial))
        if self.estimator not in CB_ESTIMATORS:
            raise SematrixError("SETTING_INVALID", f"unknown CB estimator: {self.estimator}")
        if self.ordered and self.estimator not in ("WLSMV", "DWLS", "ULS"):
            raise SematrixError(
                "SETTING_INVALID", "ordinal indicators require WLSMV, DWLS, or ULS estimator"
            )
        if self.missing not in ("fiml", "listwise", "pairwise"):
            raise SematrixError("SETTING_INVALID", f"unknown CB missing method: {self.missing}")
        if self.missing == "pairwise" and self.estimator in ("ML", "MLR", "MLM"):
            raise SematrixError(
                "SETTING_INVALID",
                "pairwise deletion requires GLS, ULS, WLS, DWLS, or WLSMV",
            )
        if self.se not in ("standard", "robust", "bootstrap"):
            raise SematrixError("SETTING_INVALID", f"unknown CB se method: {self.se}")
        if self.mimic not in ("lavaan", "Mplus", "EQS"):
            raise SematrixError("SETTING_INVALID", f"unknown CB mimic: {self.mimic}")
        if self.boot_ci_type not in ("perc", "bca.simple"):
            raise SematrixError("SETTING_INVALID", f"unknown CB boot_ci_type: {self.boot_ci_type}")
        if self.information not in ("default", "expected", "observed"):
            raise SematrixError("SETTING_INVALID", f"unknown CB information: {self.information}")
        if self.bootstrap < 2:
            raise SematrixError("SETTING_INVALID", "bootstrap must be at least 2")
        if self.likelihood not in ("normal", "wishart"):
            raise SematrixError("SETTING_INVALID", f"unknown CB likelihood: {self.likelihood}")
        if self.likelihood == "wishart" and (self.estimator != "ML" or self.missing != "listwise"):
            raise SematrixError(
                "SETTING_INVALID", "the Wishart likelihood needs estimator ML and listwise deletion"
            )
        if self.lisrel and self.std_lv:
            raise SematrixError(
                "SETTING_INVALID", "the LISREL parameterization and std.lv cannot both be chosen"
            )
        if self.estimator == "ML":
            return
        if self.bollen_stine or self.se == "bootstrap":
            raise SematrixError(
                "CB_BOOTSTRAP_NEEDS_ML", "bootstrap and Bollen-Stine need estimator ML"
            )
        if self.estimator in CB_ROBUST_ESTIMATORS:
            # "standard" would override the robust SE that define MLR, MLM, and WLSMV.
            object.__setattr__(self, "se", "robust")

    def to_dict(self) -> dict[str, Any]:
        # A Result's settings are scalars (AnalysisResult schema), so the list becomes one text.
        return {**asdict(self), "group_partial": "; ".join(self.group_partial)}
