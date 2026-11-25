// Picks the numbers to draw on the canvas from existing Results. It only looks values up;
// nothing is computed here.
import type { AnalysisResult, ConstructSpec, ListTable } from "../../shared/rpc-types";

export interface PathOverlay {
  value: number;
  /** Bootstrap p value, when a bootstrap result for the same model exists. */
  p: number | null;
}

export interface Overlay {
  paths: Map<string, PathOverlay>;
  /** Loading (reflective, single item) or weight (formative), keyed by indicator name. */
  outer: Map<string, number>;
  r2: Map<string, number>;
  source: string | null;
  /** Significance level the bootstrap ran with (ADR-014); 0.05 when there is no bootstrap. */
  alpha: number;
}

/** p < alpha, with the alpha of the overlay (never a fixed 0.05). */
export function isSignificant(p: number | null | undefined, overlay: Pick<Overlay, "alpha">): boolean {
  return p != null && p < overlay.alpha;
}

export const pathKey = (from: string, to: string): string => `${from}\u0000${to}`;

function listTable(result: AnalysisResult | undefined, name: string): ListTable | null {
  const table = result?.tables[name];
  return table?.kind === "list" ? table : null;
}

function column(table: ListTable, name: string): number {
  return table.columns.indexOf(name);
}

function number(value: unknown): number | null {
  return typeof value === "number" ? value : null;
}

/**
 * CB-SEM numbers as AMOS draws its standardized estimates: lavaan's `std_all` for paths and
 * loadings, with the p value of the unstandardized estimate, and R² from lavInspect. With the
 * LISREL conventions (ADR-057) the `std_lv` solution instead, the one LISREL draws.
 */
function fillCb(overlay: Overlay, cb: AnalysisResult): void {
  overlay.source = cb.kind;
  const scale = cb.settings.lisrel === true ? "std_lv" : "std_all";
  const paths = listTable(cb, "cb_paths");
  if (paths) {
    const [from, to, std, p] = ["from", "to", scale, "p"].map((c) => column(paths, c));
    for (const row of paths.data) {
      const value = number(row[std ?? -1]);
      if (value === null) continue;
      overlay.paths.set(pathKey(String(row[from ?? -1]), String(row[to ?? -1])), {
        value,
        p: number(row[p ?? -1]),
      });
    }
  }
  const loadings = listTable(cb, "cb_loadings");
  if (loadings) {
    const [indicator, std] = ["indicator", scale].map((c) => column(loadings, c));
    for (const row of loadings.data) {
      const value = number(row[std ?? -1]);
      if (value !== null) overlay.outer.set(String(row[indicator ?? -1]), value);
    }
  }
  const r2 = listTable(cb, "cb_r2");
  if (r2) {
    const [construct, value] = ["construct", "r2"].map((c) => column(r2, c));
    for (const row of r2.data) {
      const cell = number(row[value ?? -1]);
      if (cell !== null) overlay.r2.set(String(row[construct ?? -1]), cell);
    }
  }
}

/**
 * Overlay for the model as it is now. `matches` tells whether a result was produced from the
 * current model; results of an older model are never drawn.
 */
export function buildOverlay(
  results: AnalysisResult[],
  matches: (resultId: string) => boolean,
  constructs: ConstructSpec[],
): Overlay {
  const current = results.filter((result) => matches(result.result_id));
  const algorithm = current.find((result) => result.kind === "pls.run" || result.kind === "pls.plsc");
  const bootstrap = current.find(
    (result) => result.kind === "pls.bootstrap" || result.kind === "pls.plsc_bootstrap",
  );
  const alpha = typeof bootstrap?.settings.alpha === "number" ? bootstrap.settings.alpha : 0.05;
  const overlay: Overlay = { paths: new Map(), outer: new Map(), r2: new Map(), source: null, alpha };
  if (!algorithm && !bootstrap) {
    const cb = current.find((result) => result.kind === "cb.run");
    if (cb) fillCb(overlay, cb);
    return overlay;
  }
  overlay.source = algorithm && bootstrap ? "both" : (algorithm?.kind ?? bootstrap?.kind ?? null);

  const formative = new Set(constructs.filter((c) => c.mode === "formative").map((c) => c.id));

  const bootPrefix = bootstrap?.kind === "pls.plsc_bootstrap" ? "plsc_" : "";
  const algPrefix = algorithm?.kind === "pls.plsc" ? "plsc_" : "";

  const boot = listTable(bootstrap, `${bootPrefix}boot_path_coefficients`);
  const pValues = new Map<string, number>();
  if (boot) {
    const [from, to, original, p] = ["from", "to", "original", "p"].map((c) => column(boot, c));
    for (const row of boot.data) {
      const key = pathKey(String(row[from ?? -1]), String(row[to ?? -1]));
      const pValue = number(row[p ?? -1]);
      if (pValue !== null) pValues.set(key, pValue);
      const value = number(row[original ?? -1]);
      if (!algorithm && value !== null) overlay.paths.set(key, { value, p: pValue });
    }
  }

  const coefficients = listTable(algorithm, `${algPrefix}path_coefficients`);
  if (coefficients) {
    const [from, to, value] = ["from", "to", "value"].map((c) => column(coefficients, c));
    for (const row of coefficients.data) {
      const key = pathKey(String(row[from ?? -1]), String(row[to ?? -1]));
      const coefficient = number(row[value ?? -1]);
      if (coefficient !== null) overlay.paths.set(key, { value: coefficient, p: pValues.get(key) ?? null });
    }
  }

  const fill = (table: ListTable | null, valueColumn: string, wantFormative: boolean) => {
    if (!table) return;
    const [indicator, construct, value] = ["indicator", "construct", valueColumn].map((c) =>
      column(table, c),
    );
    for (const row of table.data) {
      if (formative.has(String(row[construct ?? -1])) !== wantFormative) continue;
      const cell = number(row[value ?? -1]);
      if (cell !== null) overlay.outer.set(String(row[indicator ?? -1]), cell);
    }
  };
  if (algorithm) {
    fill(listTable(algorithm, `${algPrefix}outer_loadings`), "value", false);
    fill(listTable(algorithm, `${algPrefix}outer_weights`), "value", true);
  } else {
    fill(listTable(bootstrap, `${bootPrefix}boot_outer_loadings`), "original", false);
    fill(listTable(bootstrap, `${bootPrefix}boot_outer_weights`), "original", true);
  }

  const r2 = listTable(algorithm, `${algPrefix}r_squared`);
  if (r2) {
    const [construct, value] = ["construct", "r2"].map((c) => column(r2, c));
    for (const row of r2.data) {
      const cell = number(row[value ?? -1]);
      if (cell !== null) overlay.r2.set(String(row[construct ?? -1]), cell);
    }
  }
  return overlay;
}
