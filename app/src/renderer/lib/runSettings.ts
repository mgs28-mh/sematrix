// What the Hitung dialog sends for CB-SEM. Pure: the form in, the settings out (principle 3).
import type { ConstructSpec } from "../../shared/rpc-types";

export type CbEstimator = "ML" | "MLR" | "MLM" | "GLS" | "ULS" | "WLS" | "DWLS" | "WLSMV";
export type CbMissing = "fiml" | "listwise" | "pairwise";

export interface CbForm {
  estimator: CbEstimator;
  missing: CbMissing;
  mimic: "lavaan" | "Mplus" | "EQS";
  information: "default" | "expected" | "observed";
  stdLv: boolean;
  /** LISREL conventions (ADR-057): its parameterization; with ML also N - 1 and listwise. */
  lisrel: boolean;
  ordered: boolean;
  bootstrapCi: boolean;
  bollen: boolean;
  bootCiType: "perc" | "bca.simple";
  nboot: number;
  seed: number;
}

/** The missing-data methods lavaan has for an estimator; the first is its default. */
export function missingOptions(estimator: CbEstimator): CbMissing[] {
  if (estimator === "ML" || estimator === "MLR") return ["fiml", "listwise"];
  return estimator === "MLM" ? ["listwise"] : ["listwise", "pairwise"];
}

/** What the select shows and what is sent: one function, so they cannot differ. */
export function effectiveMissing(estimator: CbEstimator, chosen: CbMissing): CbMissing {
  const options = missingOptions(estimator);
  return options.includes(chosen) ? chosen : (options[0] ?? "listwise");
}

/** ULS and DWLS may be ordinal; WLSMV always is. */
export function canChooseOrdered(estimator: CbEstimator): boolean {
  return estimator === "ULS" || estimator === "DWLS";
}

export function isOrdered(form: Pick<CbForm, "estimator" | "ordered">): boolean {
  return form.estimator === "WLSMV" || (canChooseOrdered(form.estimator) && form.ordered);
}

/** LISREL's N - 1 (Wishart) likelihood exists for ML only and needs listwise deletion. */
export function lisrelLikelihood(form: Pick<CbForm, "estimator" | "lisrel">): boolean {
  return form.lisrel && form.estimator === "ML";
}

/** The LISREL parameterization replaces std.lv; both cannot be sent. */
export function sentStdLv(form: Pick<CbForm, "stdLv" | "lisrel">): boolean {
  return form.stdLv && !form.lisrel;
}

/** `canBootstrap`: the analysis offers bootstrap and Bollen-Stine. */
export function cbSettings(form: CbForm, canBootstrap: boolean) {
  const robust = form.estimator === "MLR" || form.estimator === "MLM" || form.estimator === "WLSMV";
  const resample = canBootstrap && form.estimator === "ML";
  const wishart = lisrelLikelihood(form);
  return {
    estimator: form.estimator,
    ordered: isOrdered(form),
    missing: wishart ? "listwise" : effectiveMissing(form.estimator, form.missing),
    mimic: form.mimic,
    information: form.information,
    std_lv: sentStdLv(form),
    lisrel: form.lisrel,
    likelihood: wishart ? "wishart" : "normal",
    boot_ci_type: form.bootCiType,
    se: robust ? "robust" : resample && form.bootstrapCi ? "bootstrap" : "standard",
    bollen_stine: resample && form.bollen,
    bootstrap: form.nboot,
    seed: form.seed,
  };
}

/**
 * Parameters that partial invariance can free, written as the engine reads them. The first
 * loading is fixed to 1 unless std.lv; ordinal items have thresholds instead of intercepts.
 */
export function partialChoices(constructs: ConstructSpec[], stdLv: boolean, ordered: boolean): string[] {
  const loadings = constructs.flatMap((construct) =>
    (construct.higher_order?.children ?? construct.indicators)
      .slice(stdLv ? 0 : 1)
      .map((member) => `${construct.id} =~ ${member}`),
  );
  if (ordered) return loadings;
  return [...loadings, ...constructs.flatMap((c) => c.indicators).map((item) => `${item} ~ 1`)];
}
