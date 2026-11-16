import type { ConstructSpec, ModerationSpec, PathSpec } from "../../shared/rpc-types";

/** Generate reproducible read-only `seminr` R script matching the current ModelSpec. */
export function toSeminrCode(
  constructs: ConstructSpec[],
  paths: PathSpec[],
  moderations: ModerationSpec[],
): string {
  const mmLines = constructs.map((c) => {
    const inds = c.indicators.map((i) => `"${i}"`).join(", ");
    if (c.higher_order && c.higher_order.children.length > 0) {
      const dims = c.higher_order.children.map((d) => `"${d}"`).join(", ");
      const w = c.mode === "formative" ? "mode_B" : "mode_A";
      return `  higher_composite("${c.id}", c(${dims}), weights = ${w})`;
    }
    if (c.mode === "single_item" || c.indicators.length === 1) {
      return `  composite("${c.id}", single_item("${c.indicators[0] ?? ""}"), weights = mode_A)`;
    }
    const w = c.mode === "formative" ? "mode_B" : "mode_A";
    const fn = c.mode === "reflective" ? "reflective" : "composite";
    return fn === "reflective"
      ? `  reflective("${c.id}", c(${inds}))`
      : `  composite("${c.id}", c(${inds}), weights = ${w})`;
  });

  for (const m of moderations) {
    const iv = m.path[0] ?? "";
    mmLines.push(`  interaction_term(iv = "${iv}", moderator = "${m.moderator}", method = two_stage)`);
  }

  const byTarget = new Map<string, string[]>();
  for (const p of paths) {
    const list = byTarget.get(p.to) ?? [];
    list.push(`"${p.from}"`);
    byTarget.set(p.to, list);
  }
  for (const m of moderations) {
    const iv = m.path[0] ?? "";
    const dv = m.path[1] ?? "";
    if (!dv) continue;
    const list = byTarget.get(dv) ?? [];
    list.push(`"${iv}*${m.moderator}"`);
    byTarget.set(dv, list);
  }

  const smLines = Array.from(byTarget.entries()).map(([to, froms]) => {
    return `  paths(from = c(${froms.join(", ")}), to = "${to}")`;
  });

  return [
    "library(seminr)",
    "",
    "# 1. Measurement model",
    "mm <- constructs(",
    mmLines.join(",\n"),
    ")",
    "",
    "# 2. Structural model",
    "sm <- relationships(",
    smLines.join(",\n"),
    ")",
    "",
    "# 3. Estimate PLS-SEM & Bootstrapping",
    "pls_model <- estimate_pls(",
    "  data = data,",
    "  measurement_model = mm,",
    "  structural_model = sm,",
    "  inner_weights = path_weighting,",
    "  missing = mean_replacement,",
    "  maxIt = 3000,",
    "  stopCriterion = 7",
    ")",
    "",
    "boot_model <- bootstrap_model(pls_model, nboot = 5000, cores = 1, seed = 1234)",
    "summary(boot_model)",
  ].join("\n");
}
