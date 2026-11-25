// Which results still belong to the open data and model. A result carries its inputs (engine,
// result/provenance.py); it is current only while they equal what is open. Nothing is computed.
import type {
  AnalysisResult,
  ConstructSpec,
  CovarianceSpec,
  DatasetColumn,
  HypothesisSpec,
  ModelVariant,
  ModerationSpec,
  PathSpec,
} from "../../shared/rpc-types";
import { type ColumnRoles, indicatorNames } from "./columns";

export interface OpenInputs {
  dataset: { dataset_id: string; columns?: DatasetColumn[] } | null;
  constructs: ConstructSpec[];
  paths: PathSpec[];
  covariances?: CovarianceSpec[];
  moderations: ModerationSpec[];
  hypotheses: HypothesisSpec[];
  demographics?: string[] | null;
  columnRoles?: ColumnRoles;
  /** All variants of the project: a comparison is current only while its second model is one. */
  variants?: ModelVariant[];
  activeVariant?: string;
}

export interface ResultScope extends OpenInputs {
  results: AnalysisResult[];
  resultVariants: Record<string, string>;
  activeVariant: string;
}

const sorted = (items: unknown[]): string =>
  items
    .map((item) => JSON.stringify(item))
    .sort()
    .join("|");

/** The parts of a model that decide numbers: no positions, no labels, no drawing order. */
function modelKey(
  constructs: ConstructSpec[],
  paths: PathSpec[],
  moderations: ModerationSpec[] = [],
  covariances: CovarianceSpec[] = [],
): string {
  return [
    sorted(
      constructs.map((c) => [
        c.id,
        c.mode ?? "reflective",
        c.indicators ?? [],
        c.higher_order ? [...c.higher_order.children].sort() : null,
      ]),
    ),
    sorted(paths.map((p) => [p.from, p.to])),
    sorted(moderations.map((m) => [m.moderator, m.path, m.method ?? "two_stage"])),
    sorted(covariances.map((cov) => (cov.a < cov.b ? [cov.a, cov.b] : [cov.b, cov.a]))),
  ].join("#");
}

function hypothesesKey(hypotheses: HypothesisSpec[] = []): string {
  return sorted(
    hypotheses.map((h) => [h.id, h.type, h.path ?? [], h.moderation ?? null, h.direction ?? "positive"]),
  );
}

/**
 * Computed by a version whose numbers were wrong for this analysis (ADR-055). Such a result
 * must be calculated again, whatever its inputs.
 */
export function hasWrongNumbers(result: AnalysisResult): boolean {
  if ((result.numbers_revision ?? 0) >= 1) return false;
  if (result.kind === "pls.redundancy" || result.kind === "cb.invariance" || result.kind === "cb.compare")
    return true;
  // K17: before ADR-055 predict_lv was always empty, polychoric correlations were empty above
  // 8 categories, and the Mahalanobis list held every case. Cheap to calculate again.
  if (result.kind === "pls.predict" || result.kind === "data.describe") return true;
  if (result.kind !== "cb.run") return false;
  const model = result.inputs?.model;
  return (
    result.settings?.estimator === "MLR" ||
    (model?.moderations?.length ?? 0) > 0 ||
    (model?.constructs.some((construct) => construct.higher_order) ?? false)
  );
}

export function isCurrent(result: AnalysisResult, open: OpenInputs): boolean {
  const inputs = result.inputs;
  // Saved by a version that did not record its inputs: it cannot be shown to be current.
  if (!inputs || !open.dataset || inputs.dataset_id !== open.dataset.dataset_id) return false;
  if (hasWrongNumbers(result)) return false;
  if (result.kind === "data.describe") {
    // Absent = the default (text columns), which is not the same as an empty choice.
    const used = (inputs as { demographics?: string[] }).demographics ?? null;
    const now = open.demographics ?? null;
    if ((used === null) !== (now === null)) return false;
    if (used && now && sorted(used) !== sorted(now)) return false;
    // Described with a model or with confirmed columns: only while one of those names the same.
    const described = inputs.columns;
    if (!described) return true;
    const key = sorted(described);
    if (key === sorted([...new Set(open.constructs.flatMap((c) => c.indicators))])) return true;
    const confirmed = indicatorNames(open.dataset.columns ?? [], open.columnRoles ?? {});
    return confirmed !== null && key === sorted(confirmed);
  }
  if (result.kind === "pls.redundancy") {
    return (inputs.pairs ?? []).every((pair) => {
      const construct = open.constructs.find((c) => c.id === pair.construct);
      return (
        construct?.mode === "formative" &&
        JSON.stringify(construct.indicators) === JSON.stringify(pair.indicators)
      );
    });
  }
  const model = inputs.model;
  if (!model) return false;
  if (
    modelKey(model.constructs, model.paths, model.moderations, model.covariances) !==
    modelKey(open.constructs, open.paths, open.moderations, open.covariances)
  )
    return false;
  const second = inputs.model2;
  if (second && open.variants) {
    const key = modelKey(second.constructs, second.paths, second.moderations, second.covariances);
    const stillThere = open.variants.some(
      (v) =>
        v.id !== open.activeVariant && modelKey(v.constructs, v.paths, v.moderations, v.covariances) === key,
    );
    if (!stillThere) return false;
  }
  // Only bootstrapping tests hypotheses.
  if (result.kind === "pls.bootstrap" || result.kind === "pls.plsc_bootstrap")
    return hypothesesKey(model.hypotheses) === hypothesesKey(open.hypotheses);
  return true;
}

/** The newest current result of each kind for the variant on the canvas, newest first. */
export function currentResults(scope: ResultScope): AnalysisResult[] {
  const seen = new Set<string>();
  return [...scope.results]
    .sort((a, b) => (b.created_at ?? "").localeCompare(a.created_at ?? ""))
    .filter((result) => {
      if (seen.has(result.kind) || !isCurrent(result, scope)) return false;
      // Descriptives describe the data, whatever the variant.
      const variant = scope.resultVariants[result.result_id] ?? scope.activeVariant;
      if (result.kind !== "data.describe" && variant !== scope.activeVariant) return false;
      seen.add(result.kind);
      return true;
    });
}
