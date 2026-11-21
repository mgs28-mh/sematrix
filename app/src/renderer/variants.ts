// Model variants: alternative models in one project, each with its own results and Chapter IV
// draft. The store's live model fields always hold the active variant; this module keeps the
// rest of the list and moves between them.
import type { StoreApi } from "zustand";
import type { AnalysisResult, ConstructSpec, ModelVariant, PathSpec } from "../shared/rpc-types";
import { type Point, autoLayout } from "./lib/layout";
import type { Snapshot, State } from "./store";

export const FIRST_VARIANT = "v1";

export function blankVariant(): ModelVariant {
  return {
    id: FIRST_VARIANT,
    name: "Model 1",
    constructs: [],
    paths: [],
    moderations: [],
    hypotheses: [],
    layout: {},
  };
}

/** Results calculated from the active variant (results from before variants existed count as its own). */
export function variantResults(state: {
  results: AnalysisResult[];
  resultVariants: Record<string, string>;
  activeVariant: string;
}): AnalysisResult[] {
  return state.results.filter(
    (r) => (state.resultVariants[r.result_id] ?? state.activeVariant) === state.activeVariant,
  );
}

/** A saved layout, with auto-layout positions for constructs it does not place (e.g. a project made by a script). */
export function withPositions(
  constructs: ConstructSpec[],
  paths: PathSpec[],
  saved: Record<string, Point>,
): Record<string, Point> {
  if (constructs.every((c) => saved[c.id])) return saved;
  return { ...autoLayout(constructs, paths), ...saved };
}

export function snapshotOf(s: Snapshot): Snapshot {
  const { constructs, paths, moderations, hypotheses, layout } = s;
  return { constructs, paths, moderations, hypotheses, layout };
}

/** The variant list with the active entry brought up to date: model, layout and its draft. */
export function storedVariants(s: State): ModelVariant[] {
  const live = {
    ...snapshotOf(s),
    ...(s.narrativeText
      ? {
          narrative: {
            language: s.narrativeLang,
            text: s.narrativeText,
            ...(s.narrativeSpans ? { spans: s.narrativeSpans } : {}),
          },
        }
      : {}),
  };
  return s.variants.map((v) => {
    if (v.id !== s.activeVariant) return v;
    const { narrative: _old, ...rest } = v;
    return { ...rest, ...live };
  });
}

type VariantActions = Pick<State, "duplicateVariant" | "switchVariant" | "renameVariant" | "removeVariant">;

/**
 * Revisions: each variant remembers the modelRevision it had when it was left, and gets it back on
 * return, so its results (stamped with that revision and with the variant id) draw again. A new
 * variant starts above every revision in use.
 */
export function variantActions(
  set: StoreApi<State>["setState"],
  get: StoreApi<State>["getState"],
  deps: { validate: () => Promise<void> },
): VariantActions {
  return {
    duplicateVariant: async (name) => {
      const s = get();
      if (s.job) return;
      const taken = new Set(s.variants.map((v) => v.id));
      let n = s.variants.length + 1;
      while (taken.has(`v${n}`)) n += 1;
      const id = `v${n}`;
      const fresh = Math.max(s.modelRevision, ...Object.values(s.variantRevisions)) + 1;
      set({
        // The copy starts without a draft: Chapter IV is written once it has its own results.
        variants: [...storedVariants(s), { id, name: name.trim() || `Model ${n}`, ...snapshotOf(s) }],
        narrativeText: "",
        narrativeSpans: null,
        variantRevisions: { ...s.variantRevisions, [s.activeVariant]: s.modelRevision },
        activeVariant: id,
        modelRevision: fresh,
        past: [],
        future: [],
      });
      await deps.validate();
    },

    switchVariant: async (id) => {
      const s = get();
      if (id === s.activeVariant || s.job) return;
      const target = s.variants.find((v) => v.id === id);
      if (!target) return;
      const revisions = { ...s.variantRevisions, [s.activeVariant]: s.modelRevision };
      const back = revisions[id] ?? Math.max(s.modelRevision, ...Object.values(revisions)) + 1;
      set({
        variants: storedVariants(s),
        variantRevisions: revisions,
        // Each variant keeps its own Chapter IV draft.
        narrativeText: target.narrative?.text ?? "",
        narrativeLang: target.narrative?.language === "en" ? "en" : "id",
        narrativeSpans: target.narrative?.spans ?? null,
        activeVariant: id,
        constructs: target.constructs,
        paths: target.paths,
        moderations: target.moderations ?? [],
        hypotheses: target.hypotheses ?? [],
        layout: withPositions(target.constructs, target.paths, target.layout),
        modelRevision: back,
        selectedConstruct: null,
        selectedConstructs: [],
        selectedPath: null,
        editingConstruct: null,
        past: [],
        future: [],
        activeResultId:
          variantResults({ results: s.results, resultVariants: s.resultVariants, activeVariant: id })[0]
            ?.result_id ?? s.activeResultId,
        fitRequest: s.fitRequest + 1,
      });
      await deps.validate();
    },

    renameVariant: (id, name) => {
      const clean = name.trim();
      if (!clean) return;
      set((state) => ({ variants: state.variants.map((v) => (v.id === id ? { ...v, name: clean } : v)) }));
    },

    removeVariant: async (id) => {
      const s = get();
      if (s.variants.length <= 1 || s.job) return;
      if (id === s.activeVariant) {
        const other = s.variants.find((v) => v.id !== id);
        if (other) await get().switchVariant(other.id);
      }
      set((state) => {
        const { [id]: _gone, ...revisions } = state.variantRevisions;
        return { variants: state.variants.filter((v) => v.id !== id), variantRevisions: revisions };
      });
    },
  };
}
