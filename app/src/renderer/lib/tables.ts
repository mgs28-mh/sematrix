// Turns a Result table into rows of display text. Labels follow SmartPLS 4 (ADR-018) and are
// the same in both UI languages. All number formatting goes through format.ts.
import type { AnalysisResult, Cell, ResultTable } from "../../shared/rpc-types";
import { formatApaP, formatCell, formatPercent } from "./format";

/** Model Fit as AMOS names it (ADR-028), the same names as export/docx_export.py. */
const FIT_LABELS: Record<string, string> = {
  chisq: "CMIN",
  df: "DF",
  cmin_df: "CMIN/DF",
  pvalue: "P",
  pvalue_bollen_stine: "P (Bollen-Stine)",
  cfi: "CFI",
  tli: "TLI",
  rmsea: "RMSEA",
  "rmsea.ci.lower": "RMSEA LO 90",
  "rmsea.ci.upper": "RMSEA HI 90",
  pclose: "PCLOSE",
  srmr: "SRMR",
  gfi: "GFI",
  agfi: "AGFI",
  gfi_lavaan: "GFI (lavaan)",
  aic: "AIC",
  bic: "BIC",
  nfi: "NFI",
};
const FIT_P_MEASURES = new Set(["pvalue", "pvalue_bollen_stine", "pclose"]);
const P_COLUMNS = new Set(["p", "indirect_p", "direct_p", "cvm_p"]);

const COLUMN_LABELS: Record<string, string> = {
  value: "",
  original: "Original sample (O)",
  mean: "Sample mean (M)",
  stdev: "Standard deviation (STDEV)",
  t: "T statistics (|O/STDEV|)",
  p: "P values",
  r2: "R-square",
  r2_adj: "R-square adjusted",
  alpha: "Cronbach's alpha",
  rho_a: "Composite reliability (rho_a)",
  rho_c: "Composite reliability (rho_c)",
  ave: "Average variance extracted (AVE)",
  vif: "VIF",
  bic: "BIC",
  aic: "AIC",
  q2_predict: "Q²predict",
  pls_rmse: "PLS-SEM_RMSE",
  pls_mae: "PLS-SEM_MAE",
  lm_rmse: "LM_RMSE",
  lm_mae: "LM_MAE",
  iterations: "Iterations",
  converged: "Converged",
  stop_criterion: "Stop criterion",
  n: "Number of observations used",
  missing: "Missing",
  median: "Median",
  min: "Observed min",
  max: "Observed max",
  sd: "Standard deviation",
  excess_kurtosis: "Excess kurtosis",
  skewness: "Skewness",
  cvm_p: "Cramér-von Mises p value",
  statistic: "Test statistic",
  rows: "Rows",
  complete_rows: "Complete rows",
  missing_cells: "Missing cells",
  missing_share: "Share of missing cells",
  bias: "Bias",
  indirect: "Specific indirect effect",
  indirect_p: "P values (indirect)",
  direct: "Direct effect",
  direct_p: "P values (direct)",
  type: "Type",
  direction: "Hypothesised sign",
  decision: "Decision",
  level: "Moderator level",
  slope: "Simple slope",
  share: "Percent",
  saturated: "Saturated model",
  estimated: "Estimated model",
  est_1: "Path (Group 1)",
  est_2: "Path (Group 2)",
  diff: "Difference",
  p_henseler: "PLS-MGA p",
  p_chin: "Permutation p",
  p_keil: "Parametric p",
  p_nitzl: "Welch-Satterthwait p",
  correlation: "Original correlation",
  invariant: "Invariant",
  global_item: "Global item",
  path_coef: "Path coefficient",
  comparison: "Comparison",
  df: "df",
  test_type: "Test type",
  est: "Estimate",
  se: "Std. Err",
  z: "z-value",
  std_all: "Std.all",
  std_lv: "Std.lv",
  se_lv: "SE (std.lv)",
  cr: "Composite reliability (CR)",
  mi: "MI",
  epc: "EPC",
  sepc_all: "Std.all EPC",
  chisq: "Chi-square",
  cfi: "CFI",
  rmsea: "RMSEA",
  srmr: "SRMR",
  delta_cfi: "ΔCFI",
  delta_chisq: "ΔChi-square",
  delta_df: "Δdf",
  delta_p: "p (ΔChi-square)",
  chisq_diff: "ΔChi-square",
  df_diff: "Δdf",
  d2: "Mahalanobis D²",
  shapiro_p: "Shapiro-Wilk p value",
  rmse: "RMSE",
  mae: "MAE",
};

/** Labels that differ in one report: SmartPLS calls the mean "Mean" in Descriptives. */
const LABEL_OVERRIDES: { when: string; labels: Record<string, string> }[] = [
  { when: "cvm_p", labels: { mean: "Mean" } },
  { when: "measure", labels: { value: "Coefficient" } },
];

/** The two models of cb.compare: the one it was run from, and the chosen variant. */
const COMPARED: Record<string, string> = { model_1: "Base model", model_2: "Compared model" };

/** Key columns that together form the row label, and the arrow drawn between them. */
/**
 * `label` builds the row label from the key cells; the default joins them with `join`.
 * A mediation route ("COMP -> CUSA -> CUSL") already names from and to.
 */
const KEY_SETS: { keys: string[]; join: string; label?: (keys: string[]) => string }[] = [
  { keys: ["route", "from", "to"], join: "", label: (k) => k[0] ?? "" },
  { keys: ["hypothesis", "relation"], join: ": " },
  // Respondent profile; a missing answer has no category (null).
  { keys: ["variable", "category"], join: "", label: (k) => `${k[0]}: ${k[1] === "null" ? "-" : k[1]}` },
  { keys: ["moderator", "iv", "dv"], join: "", label: (k) => `${k[0]}: ${k[1]} -> ${k[2]}` },
  {
    keys: ["group_1", "group_2", "from", "to"],
    join: "",
    label: (k) => `${k[0]} vs ${k[1]}: ${k[2]} -> ${k[3]}`,
  },
  { keys: ["group_1", "group_2", "construct"], join: "", label: (k) => `${k[0]} vs ${k[1]}: ${k[2]}` },
  { keys: ["construct", "global_item"], join: " -> " },
  { keys: ["comparison"], join: "" },
  { keys: ["lhs", "op", "rhs"], join: " " },
  { keys: ["name", "formula"], join: ": " },
  { keys: ["step"], join: "" },
  { keys: ["model"], join: "", label: (k) => COMPARED[k[0] ?? ""] ?? k[0] ?? "" },
  { keys: ["lhs", "rhs"], join: " <-> " },
  { keys: ["group", "construct"], join: ": " },
  { keys: ["route", "effect"], join: "", label: (k) => `${k[0]} (${k[1]})` },
  { keys: ["indicator", "value"], join: ": " },
  { keys: ["row"], join: "", label: (k) => `Row ${k[0]}` },
  { keys: ["from", "to"], join: " -> " },
  { keys: ["indicator", "construct"], join: " <- " },
  { keys: ["construct_a", "construct_b"], join: " <-> " },
  { keys: ["construct"], join: "" },
  { keys: ["indicator"], join: "" },
  { keys: ["measure"], join: "", label: (k) => FIT_LABELS[k[0] ?? ""] ?? k[0] ?? "" },
];

/** Text for coded values. Mediation types (Zhao et al., 2010) as Hair et al. (2022, ch. 7). */
const VALUE_LABELS: Record<string, Record<string, string>> = {
  type: {
    complementary: "Complementary (partial mediation)",
    competitive: "Competitive (partial mediation)",
    indirect_only: "Indirect-only (full mediation)",
    direct_only: "Direct-only (no mediation)",
    no_effect: "No effect (no mediation)",
    direct: "Direct",
    indirect: "Indirect",
    moderation: "Moderation",
  },
  direction: { positive: "Positive", negative: "Negative", none: "Non-directional" },
  decision: { supported: "Supported", not_supported: "Not supported", not_available: "Not available" },
};
const LEVELS: Record<number, string> = { [-1]: "-1 SD", 0: "Mean", 1: "+1 SD" };

const INTEGER_COLUMNS = new Set([
  "iterations",
  "n",
  "missing",
  "rows",
  "complete_rows",
  "missing_cells",
  "df",
  "df_diff",
  "delta_df",
]);
const RAW_COLUMNS = new Set(["stop_criterion"]);

export interface DisplayTable {
  headers: string[];
  rows: { label: string; cells: string[] }[];
}

function ciLabels(settings: AnalysisResult["settings"]): [string, string] {
  const alpha = typeof settings.alpha === "number" ? settings.alpha : 0.05;
  const low = settings.tails === 1 ? alpha : alpha / 2;
  return [formatPercent(low), formatPercent(1 - low)];
}

/** `apa`: the manuscript's p values ("< 0.001"); result tables keep SmartPLS's 0.000. */
export function toDisplay(
  table: ResultTable,
  settings: AnalysisResult["settings"],
  apa = false,
): DisplayTable {
  const pattern = table.meta.format;
  if (table.kind === "matrix") {
    return {
      headers: table.columns,
      rows: table.index.map((label, i) => ({
        label,
        cells: (table.data[i] ?? []).map((value) => formatCell(value, pattern)),
      })),
    };
  }
  const keySet = KEY_SETS.find((set) => set.keys.every((key, i) => table.columns[i] === key));
  const keyCount = keySet?.keys.length ?? 0;
  const [ciLow, ciHigh] = ciLabels(settings);
  const valueColumns = table.columns.slice(keyCount);
  const headers = valueColumns.map((column) => {
    if (column === "ci_lo") return ciLow;
    if (column === "ci_hi") return ciHigh;
    const override = LABEL_OVERRIDES.find((o) => table.columns.includes(o.when))?.labels[column];
    return override ?? COLUMN_LABELS[column] ?? column;
  });
  const rows = table.data.map((row) => ({
    label: keySet?.label
      ? keySet.label(row.slice(0, keyCount).map(String))
      : row
          .slice(0, keyCount)
          .map(String)
          .join(keySet?.join ?? ""),
    cells: row.slice(keyCount).map((value: Cell | undefined, i) => {
      const column = valueColumns[i] ?? "";
      if (typeof value === "string" && VALUE_LABELS[column]) return VALUE_LABELS[column]?.[value] ?? value;
      if (column === "share" && typeof value === "number") return formatPercent(value);
      const measure = table.columns[0] === "measure" && column === "value" ? String(row[0]) : "";
      if (measure === "df") return formatCell(value, "0");
      if (apa && typeof value === "number" && (P_COLUMNS.has(column) || FIT_P_MEASURES.has(measure)))
        return formatApaP(value);
      if (column === "level" && typeof value === "number") return LEVELS[value] ?? String(value);
      if (INTEGER_COLUMNS.has(column) || RAW_COLUMNS.has(column)) return formatCell(value, "0");
      return formatCell(value, pattern === "0" ? "0.000" : pattern);
    }),
  }));
  return { headers, rows };
}

/** Tab-separated text of what is on screen, ready to paste into Word or Excel. */
export function toTsv(display: DisplayTable): string {
  const lines = [["", ...display.headers].join("\t")];
  for (const row of display.rows) lines.push([row.label, ...row.cells].join("\t"));
  return lines.join("\n");
}

/** Table names grouped by report section, in the order the engine returned them. */
export function groupTables(result: AnalysisResult): { group: string; tables: string[] }[] {
  const groups: { group: string; tables: string[] }[] = [];
  for (const [name, table] of Object.entries(result.tables)) {
    const group = groups.find((entry) => entry.group === table.meta.group);
    if (group) group.tables.push(name);
    else groups.push({ group: table.meta.group, tables: [name] });
  }
  return groups;
}
