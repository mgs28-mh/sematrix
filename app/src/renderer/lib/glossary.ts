// The glossary terms (Help > Glosarium) and which term explains which result table (W5.7).
// One list for both, so a table tooltip and the glossary cannot say different things.

export const TERMS = [
  "construct",
  "indicator",
  "mode",
  "role",
  "loading",
  "weight",
  "reliability",
  "ave",
  "htmt",
  "fornell",
  "vif",
  "path",
  "r2",
  "f2",
  "q2",
  "bootstrap",
  "interval",
  "mediation",
  "moderation",
  "hoc",
  "plsc",
  "mga",
  "cvpat",
  "srmr",
  "cfi",
  "rmsea",
  "gfi",
  "fiml",
  "mi",
  "covariance",
  "invariance",
  "latent_mean",
  "lrt",
  "power",
  "seed",
  "status",
] as const;

export type Term = (typeof TERMS)[number];

/** Catalog table name (without the plsc_/boot_ prefixes and _bca suffix) -> glossary term. */
const TABLE_TERM: Record<string, Term> = {
  outer_loadings: "loading",
  cb_loadings: "loading",
  cross_loadings: "loading",
  outer_weights: "weight",
  reliability: "reliability",
  cb_reliability: "reliability",
  htmt: "htmt",
  htmt2: "htmt",
  cb_htmt: "htmt",
  fornell_larcker: "fornell",
  vif_outer: "vif",
  vif_inner: "vif",
  path_coefficients: "path",
  cb_paths: "path",
  hypothesis_tests: "path",
  r_squared: "r2",
  cb_r2: "r2",
  f_squared: "f2",
  predict_mv: "q2",
  predict_lv: "q2",
  effects_indirect_total: "mediation",
  specific_indirect: "mediation",
  mediation_analysis: "mediation",
  cb_defined: "mediation",
  simple_slopes: "moderation",
  model_fit: "srmr",
  cb_fit_measures: "cfi",
  cb_mi: "mi",
  cb_covariances: "covariance",
  cb_invariance: "invariance",
  micom_step2: "invariance",
  micom_step3_mean: "invariance",
  micom_step3_var: "invariance",
  cb_latent_means: "latent_mean",
  cb_lrt: "lrt",
  mga_group_paths: "mga",
  cvpat_comparison: "cvpat",
};

/** The glossary term that explains a result table, if there is one. */
export function termOfTable(table: string): Term | null {
  const bare = table
    .replace(/^plsc_/, "")
    .replace(/^boot_/, "")
    .replace(/_bca$/, "");
  return TABLE_TERM[bare] ?? null;
}
