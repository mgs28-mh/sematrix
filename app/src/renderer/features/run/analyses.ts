// The analyses of the Hitung dialog: which settings each one has, and what keeps it from running.
import type { ConstructSpec, JobKind, ModerationSpec } from "../../../shared/rpc-types";

export type Field =
  | "algorithm"
  | "bootstrap"
  | "ci"
  | "seed"
  | "predict"
  | "groups"
  | "redundancy"
  | "compareModel"
  | "cb"
  | "cbBootstrap"
  | "partial";

export interface Analysis {
  kind: JobKind;
  group: "main" | "more" | "cb";
  fields: Field[];
}

/** Also the order of a usual thesis: estimate, test, predict. */
export const ANALYSES: Analysis[] = [
  { kind: "pls.run", group: "main", fields: ["algorithm"] },
  { kind: "pls.bootstrap", group: "main", fields: ["bootstrap", "ci", "seed", "algorithm"] },
  { kind: "pls.predict", group: "main", fields: ["predict", "seed", "algorithm"] },
  { kind: "pls.plsc", group: "more", fields: ["algorithm"] },
  { kind: "pls.plsc_bootstrap", group: "more", fields: ["bootstrap", "seed", "algorithm"] },
  { kind: "pls.mga", group: "more", fields: ["groups", "bootstrap", "seed", "algorithm"] },
  { kind: "pls.redundancy", group: "more", fields: ["redundancy", "algorithm"] },
  { kind: "pls.cvpat", group: "more", fields: ["compareModel", "predict", "seed", "algorithm"] },
  { kind: "cb.run", group: "cb", fields: ["cb", "cbBootstrap"] },
  { kind: "cb.invariance", group: "cb", fields: ["groups", "cb", "partial"] },
  { kind: "cb.compare", group: "cb", fields: ["compareModel", "cb"] },
];

export interface RunContext {
  hasData: boolean;
  busy: boolean;
  engineReady: boolean;
  constructs: ConstructSpec[];
  moderations: ModerationSpec[];
  valid: boolean;
  /** The CB-SEM rules pass (K8); absent = same as `valid`. */
  cbValid?: boolean;
  variantCount: number;
}

/** i18n key of what blocks the analysis, or null. The engine checks again. */
export function blocker(kind: JobKind, c: RunContext): string | null {
  if (!c.engineReady) return "run.need_engine";
  if (!c.hasData) return "run.need_data";
  if (c.busy) return "run.busy";
  if (c.constructs.length === 0) return "run.need_model";

  const hoc = c.constructs.some((x) => x.higher_order);
  const formative = c.constructs.some((x) => x.mode === "formative" && !x.higher_order);
  const moderated = c.moderations.length > 0;

  if (kind === "cb.run" || kind === "cb.invariance" || kind === "cb.compare") {
    if (c.constructs.some((x) => x.mode === "formative")) return "errors.MODEL_CB_FORMATIVE";
    if (kind !== "cb.run" && moderated) return "errors.MODEL_CB_MODERATION";
    if (kind === "cb.compare" && c.variantCount < 2) return "run.need_variant";
    if (c.constructs.some((x) => !x.higher_order && x.indicators.length === 0))
      return "errors.MODEL_NO_INDICATORS";
    return (c.cbValid ?? c.valid) ? null : "run.need_model";
  }
  if (kind === "pls.redundancy") return formative ? null : "run.need_formative";
  if (!c.valid) return "run.need_model";
  const simpleOnly = ["pls.predict", "pls.plsc", "pls.plsc_bootstrap", "pls.mga", "pls.cvpat"];
  if (simpleOnly.includes(kind) && (moderated || hoc)) return "run.no_moderation_hoc";
  if (kind === "pls.cvpat" && c.variantCount < 2) return "run.need_variant";
  return null;
}
