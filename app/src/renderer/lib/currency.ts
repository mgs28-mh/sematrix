// Which results still belong to the open data and model. A result carries its inputs (engine,
// result/provenance.py); it is current only while they equal what is open. Nothing is computed.
import type {
  AnalysisResult,
  ConstructSpec,
  CovarianceSpec,
  HypothesisSpec,
  ModerationSpec,
  PathSpec,
} from "../../shared/rpc-types";

export interface OpenInputs {
  dataset: { dataset_id: string } | null;
  constructs: ConstructSpec[];
  paths: PathSpec[];
  covariances?: CovarianceSpec[];
  moderations: ModerationSpec[];
  hypotheses: HypothesisSpec[];
  demographics?: string[] | null;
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

export function isCurrent(result: AnalysisResult, open: OpenInputs): boolean {
  const inputs = result.inputs;
  // Saved by a version that did not record its inputs: it cannot be shown to be current.
  if (!inputs || !open.dataset || inputs.dataset_id !== open.dataset.dataset_id) return false;
  if (result.kind === "data.describe") {
    const describedDemo = (inputs as { demographics?: string[] }).demographics ?? [];
    if (sorted(describedDemo) !== sorted(open.demographics ?? [])) return false;
    // Described with a model: only while that model has the same indicators.
    const described = inputs.columns;
    if (!described) return true;
    return sorted(described) === sorted([...new Set(open.constructs.flatMap((c) => c.indicators))]);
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
