// Application state. All numbers come from the engine; this store only moves them around.
import { create } from "zustand";
import type {
  AnalysisResult,
  ConstructMode,
  ConstructSpec,
  DatasetInfo,
  Hello,
  InterpretResult,
  JobKind,
  NarrativeResult,
  PathSpec,
  ProjectOpenResult,
  ProjectSaveResult,
  RpcFailure,
  RpcNotification,
  SemoraBridge,
  ValidationReport,
  HypothesisSpec,
  TransformOperation,
  ModerationMethod,
  ModerationSpec,
  ModelVariant,
} from "../shared/rpc-types";
import { type AlignMode, type Point, alignedLayout, autoLayout, nextFreePosition } from "./lib/layout";
import { autoGroup, pruneHypotheses, pruneModerations, toModelSpec, uniqueId } from "./lib/model";

declare global {
  interface Window {
    semora: SemoraBridge;
    __semoraSmoke?: (dataPath: string, examplePath?: string) => Promise<unknown>;
    __semoraView?: (view: string) => Promise<void>;
    __semoraTheme?: (theme: "light" | "dark") => void;
  }
}

export interface AppError {
  code: string;
  message: string;
}

interface RunningJob {
  id: string;
  kind: JobKind;
  fraction: number | null;
  etaSeconds: number | null;
}

export type View = "data" | "model" | "results" | "narrative";
export type Tool = "select" | "path";

interface Snapshot {
  constructs: ConstructSpec[];
  paths: PathSpec[];
  moderations: ModerationSpec[];
  hypotheses: HypothesisSpec[];
  layout: Record<string, Point>;
}

/** A one-off instruction for the canvas, which owns the zoom (React Flow). */
export type CanvasCommandKind = "zoom-in" | "zoom-out" | "fit";

const FIRST_VARIANT = "v1";

function blankVariant(): ModelVariant {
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

export interface RecommendWhatIf {
  indicator: string;
  construct: string;
  loading: number;
  ave_before: number | null;
  ave_after: number | null;
  rho_c_before: number | null;
  rho_c_after: number | null;
  max_htmt_before: number | null;
  max_htmt_after: number | null;
}

export interface RecommendDiscriminant {
  construct_a: string;
  construct_b: string;
  htmt: number;
  threshold: number;
  top_indicator: string | null;
  top_cross_loading: number | null;
}

export interface RecommendSampleSize {
  n: number;
  min_path: number;
  min_n_required: number;
  adequate: boolean;
  method: string;
}

export interface RecommendResult {
  what_if: RecommendWhatIf[];
  discriminant: RecommendDiscriminant[];
  sample_size: RecommendSampleSize | null;
}

/** A crash snapshot found at start (`project.recovery_list`, ADR-040). */
export interface RecoveryItem {
  key: string;
  project_path: string | null;
  base_revision: string | null;
  project_uuid: string;
  saved_at: string;
  app_version: string;
  autosave_path: string;
}

/** Autosave interval (ADR-025: every 2 minutes). */
export const AUTOSAVE_MS = 120_000;

interface State {
  engine: "starting" | "ready" | "failed";
  hello: Hello | null;
  dataset: DatasetInfo | null;
  /** The imported data set; `dataset` is it with `transforms` applied (docs/06). */
  sourceDataset: DatasetInfo | null;
  transforms: TransformOperation[];
  /** Categorical columns for the respondent profile; null = the text columns. */
  demographics: string[] | null;
  dataPath: string | null;
  missingMarkers: string;
  constructs: ConstructSpec[];
  paths: PathSpec[];
  /** Moderators on paths (two-stage by default); pruned when their path or moderator goes. */
  moderations: ModerationSpec[];
  /** Stated hypotheses H1..Hn; pruned like moderations. Tested by bootstrapping (docs/08). */
  hypotheses: HypothesisSpec[];
  /** Top-left corner of each construct on the canvas. */
  layout: Record<string, Point>;
  /** Changes whenever constructs or paths change; results remember the revision they used. */
  modelRevision: number;
  resultRevisions: Record<string, number>;
  resultTimes: Record<string, number>;
  selectedConstruct: string | null;
  /** Every selected construct (Ctrl+click, Shift+drag); selectedConstruct is set only when there is one. */
  selectedConstructs: string[];
  selectedPath: PathSpec | null;
  editingConstruct: string | null;
  tool: Tool;
  /** Incremented when the canvas should zoom to show the whole model. */
  fitRequest: number;
  canvasCommand: { kind: CanvasCommandKind; seq: number } | null;
  /** Model variants of this project; the live model fields hold the active one. */
  variants: ModelVariant[];
  activeVariant: string;
  /** modelRevision each inactive variant had when it was left, so its results show again on return. */
  variantRevisions: Record<string, number>;
  /** Which variant each result was calculated from. */
  resultVariants: Record<string, string>;
  past: Snapshot[];
  future: Snapshot[];
  validation: ValidationReport | null;
  job: RunningJob | null;
  results: AnalysisResult[];
  activeResultId: string | null;
  interpretations: Record<string, InterpretResult>;
  recommendations: Record<string, RecommendResult>;
  narrativeText: string;
  narrativeLang: "id" | "en";
  projectPath: string | null;
  projectUuid: string | null;
  projectRevision: string | null;
  projectConflict: { path: string } | null;
  /** Names this session's crash snapshot: the project uuid once known, else a session id. */
  autosaveKey: string;
  /** Crash snapshots left by an earlier session, offered once at start. */
  recovery: RecoveryItem[];
  updateInfo: {
    available: boolean;
    current_version: string;
    latest_version?: string;
    notes?: string;
    installer?: string;
  } | null;
  view: View;
  error: AppError | null;
  notice: string | null;

  init: () => Promise<void>;
  setMissingMarkers: (value: string) => void;
  importData: (path: string, options?: { sheet?: string; headerRow?: number }) => Promise<void>;
  setModel: (constructs: ConstructSpec[], paths: PathSpec[]) => Promise<void>;
  setTransforms: (transforms: TransformOperation[]) => Promise<void>;
  /** Make a construct higher-order with these dimensions, or ordinary again (null). */
  setHigherOrder: (id: string, children: string[] | null) => Promise<void>;
  setDemographics: (demographics: string[] | null) => void;
  autoGroup: () => Promise<void>;
  autoLayout: () => void;
  addConstruct: (name: string, indicators: string[], position?: Point) => Promise<string>;
  addIndicators: (id: string, indicators: string[]) => Promise<void>;
  removeIndicator: (id: string, indicator: string) => Promise<void>;
  renameConstruct: (id: string, name: string) => Promise<void>;
  removeConstruct: (id: string) => Promise<void>;
  setMode: (id: string, mode: ConstructMode) => Promise<void>;
  addPath: (from: string, to: string) => Promise<void>;
  removePath: (from: string, to: string) => Promise<void>;
  addModeration: (moderator: string, from: string, to: string, method?: ModerationMethod) => Promise<void>;
  removeModeration: (id: string) => Promise<void>;
  setHypotheses: (hypotheses: HypothesisSpec[]) => Promise<void>;
  moveConstruct: (id: string, position: Point) => void;
  /** Remember the current model so the next change can be undone (used before a drag). */
  checkpoint: () => void;
  undo: () => Promise<void>;
  redo: () => Promise<void>;
  selectConstruct: (id: string | null) => void;
  selectPath: (path: PathSpec | null) => void;
  setEditing: (id: string | null) => void;
  setTool: (tool: Tool) => void;
  run: (kind: JobKind, settings?: Record<string, unknown>) => Promise<AnalysisResult | null>;
  cancel: () => Promise<void>;
  selectResult: (id: string) => void;
  evaluateResult: (id: string) => Promise<void>;
  loadRecommendations: (id: string, withWhatIf?: boolean) => Promise<void>;
  setNarrativeText: (text: string) => void;
  generateNarrative: (language: "id" | "en", apaStrict?: boolean) => Promise<void>;
  exportDocx: (title: string) => Promise<void>;
  exportXlsx: () => Promise<void>;
  exportDiagnostics: (includeData: boolean) => Promise<void>;
  saveProject: (saveAs?: boolean, forceOverwrite?: boolean) => Promise<void>;
  dismissConflict: () => void;
  openProject: (path: string) => Promise<void>;
  /** Write a crash snapshot when something changed since the last one (ADR-040). */
  autosave: () => Promise<void>;
  recover: (item: RecoveryItem) => Promise<void>;
  discardRecovery: (key: string) => Promise<void>;
  setView: (view: View) => void;
  dismiss: () => void;
  newProject: () => void;
  setConstructSelection: (ids: string[]) => void;
  alignConstructs: (mode: AlignMode) => void;
  canvas: (kind: CanvasCommandKind) => void;
  duplicateVariant: (name: string) => Promise<void>;
  switchVariant: (id: string) => Promise<void>;
  renameVariant: (id: string, name: string) => void;
  removeVariant: (id: string) => Promise<void>;
}

const HISTORY_LIMIT = 60;
const jobVariants = new Map<string, string>();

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

const waiters = new Map<string, (result: AnalysisResult | null) => void>();
const jobRevisions = new Map<string, number>();
let subscribed = false;
let autosaveTimer: ReturnType<typeof setInterval> | null = null;
/** What the last autosave wrote; an unchanged project is not written again. */
let lastAutosave = "";

/** A saved layout, with auto-layout positions for constructs it does not place (e.g. a project made by a script). */
function withPositions(
  constructs: ConstructSpec[],
  paths: PathSpec[],
  saved: Record<string, Point>,
): Record<string, Point> {
  if (constructs.every((c) => saved[c.id])) return saved;
  return { ...autoLayout(constructs, paths), ...saved };
}

function toError(failure: RpcFailure): AppError {
  return { code: failure.dataCode ?? "unknown", message: failure.message };
}

/** Keeps the mode sensible when the number of indicators changes. */
function withMode(construct: ConstructSpec): ConstructSpec {
  if (construct.indicators.length === 1 && construct.mode === "reflective") {
    return { ...construct, mode: "single_item" };
  }
  if (construct.indicators.length > 1 && construct.mode === "single_item") {
    return { ...construct, mode: "reflective" };
  }
  return construct;
}

export const useStore = create<State>((set, get) => {
  async function call<T>(method: string, params?: Record<string, unknown>): Promise<T | null> {
    const reply = await window.semora.call<T>(method, params);
    if (reply.ok) return reply.result;
    set({ error: toError(reply.error) });
    return null;
  }

  /** What `project.save` and `project.autosave` write (docs/10). */
  function projectContent(): Record<string, unknown> {
    const s = get();
    return {
      dataset_id: s.dataset?.dataset_id ?? null,
      source_dataset_id: s.sourceDataset?.dataset_id ?? null,
      transforms: s.transforms,
      model: {
        constructs: s.constructs,
        paths: s.paths,
        moderations: s.moderations,
        hypotheses: s.hypotheses,
        layout: s.layout,
        // One model: the file stays exactly as before variants existed.
        ...(s.variants.length > 1
          ? {
              variants: storedVariants(),
              active_variant: s.activeVariant,
              result_variants: Object.fromEntries(
                s.results.map((r) => [r.result_id, s.resultVariants[r.result_id] ?? s.activeVariant]),
              ),
            }
          : {}),
      },
      result_ids: s.results.map((r) => r.result_id),
      narrative: s.narrativeText ? { language: s.narrativeLang, text: s.narrativeText } : null,
    };
  }

  async function validate(): Promise<void> {
    const { constructs, paths, moderations, hypotheses } = get();
    if (constructs.length === 0) {
      set({ validation: null });
      return;
    }
    const model = toModelSpec(constructs, paths, moderations, hypotheses);
    const reply = await window.semora.call<ValidationReport>("model.validate", { model });
    // Ignore the answer if the model changed while we were waiting.
    if (
      reply.ok &&
      get().constructs === constructs &&
      get().paths === paths &&
      get().moderations === moderations &&
      get().hypotheses === hypotheses
    ) {
      set({ validation: reply.result });
    }
  }

  function snapshot(): Snapshot {
    const { constructs, paths, moderations, hypotheses, layout } = get();
    return { constructs, paths, moderations, hypotheses, layout };
  }

  /** The active variant as it is now: model, layout and its Chapter IV draft. */
  function liveVariant(): Omit<ModelVariant, "id" | "name"> {
    const { narrativeText, narrativeLang } = get();
    return {
      ...snapshot(),
      ...(narrativeText ? { narrative: { language: narrativeLang, text: narrativeText } } : {}),
    };
  }

  /** The variant list with the active entry brought up to date. */
  function storedVariants(): ModelVariant[] {
    const { variants, activeVariant } = get();
    const live = liveVariant();
    return variants.map((v) => {
      if (v.id !== activeVariant) return v;
      const { narrative: _old, ...rest } = v;
      return { ...rest, ...live };
    });
  }

  function remember(): void {
    set((state) => ({ past: [...state.past, snapshot()].slice(-HISTORY_LIMIT), future: [] }));
  }

  async function restore(target: Snapshot): Promise<void> {
    const known = new Set(target.constructs.map((construct) => construct.id));
    set((state) => ({
      constructs: target.constructs,
      paths: target.paths,
      moderations: target.moderations,
      hypotheses: target.hypotheses,
      layout: target.layout,
      modelRevision: state.modelRevision + 1,
      selectedConstruct:
        state.selectedConstruct && known.has(state.selectedConstruct) ? state.selectedConstruct : null,
      selectedConstructs: state.selectedConstructs.filter((id) => known.has(id)),
      selectedPath: null,
      editingConstruct: null,
    }));
    await validate();
  }

  async function onNotification(notification: RpcNotification): Promise<void> {
    const { job_id: jobId } = notification.params;
    if (notification.method === "job.progress") {
      const job = get().job;
      if (job?.id === jobId) {
        set({
          job: {
            ...job,
            fraction: notification.params.fraction ?? null,
            etaSeconds: notification.params.eta_seconds ?? null,
          },
        });
      }
      return;
    }
    let result: AnalysisResult | null = null;
    if (notification.method === "job.done" && notification.params.result_id) {
      result = await call<AnalysisResult>("result.get", { result_id: notification.params.result_id });
      if (result) {
        const done = result;
        const revision = jobRevisions.get(jobId) ?? -1;
        const variant = jobVariants.get(jobId) ?? get().activeVariant;
        set((state) => ({
          results: [done, ...state.results],
          resultVariants: { ...state.resultVariants, [done.result_id]: variant },
          activeResultId: done.result_id,
          resultRevisions: { ...state.resultRevisions, [done.result_id]: revision },
          resultTimes: { ...state.resultTimes, [done.result_id]: Date.now() },
          // PLSpredict has nothing to draw on the canvas, so show its tables.
          view: done.kind === "pls.predict" ? "results" : state.view,
        }));
        void get().evaluateResult(done.result_id);
      }
    } else if (notification.method === "job.failed") {
      const error = notification.params.error;
      if (error?.code === "JOB_CANCELLED") set({ notice: "run.cancelled" });
      else set({ error: { code: error?.code ?? "unknown", message: error?.message ?? "" } });
    }
    jobRevisions.delete(jobId);
    jobVariants.delete(jobId);
    if (get().job?.id === jobId) set({ job: null });
    waiters.get(jobId)?.(result);
    waiters.delete(jobId);
  }

  /** Apply a model change. `record` is false when the caller already made a checkpoint. */
  async function applyModel(
    constructs: ConstructSpec[],
    paths: PathSpec[],
    record = true,
    wanted: ModerationSpec[] = get().moderations,
    wantedHypotheses: HypothesisSpec[] = get().hypotheses,
  ): Promise<void> {
    if (record) remember();
    const moderations = pruneModerations(wanted, constructs, paths);
    const hypotheses = pruneHypotheses(wantedHypotheses, paths, moderations);
    const previous = get().layout;
    const known = new Set(constructs.map((construct) => construct.id));
    const layout: Record<string, Point> = {};
    let fallback: Record<string, Point> | null = null;
    for (const construct of constructs) {
      const existing = previous[construct.id];
      if (existing) {
        layout[construct.id] = existing;
      } else {
        fallback ??= autoLayout(constructs, paths);
        layout[construct.id] = fallback[construct.id] ?? nextFreePosition(layout);
      }
    }
    set((state) => {
      const path = state.selectedPath;
      const pathStillThere = path !== null && paths.some((p) => p.from === path.from && p.to === path.to);
      return {
        constructs,
        paths,
        moderations,
        hypotheses,
        layout,
        modelRevision: state.modelRevision + 1,
        selectedConstruct:
          state.selectedConstruct && known.has(state.selectedConstruct) ? state.selectedConstruct : null,
        selectedConstructs: state.selectedConstructs.filter((id) => known.has(id)),
        selectedPath: pathStillThere ? path : null,
      };
    });
    await validate();
  }

  return {
    engine: "starting",
    hello: null,
    dataset: null,
    sourceDataset: null,
    transforms: [],
    demographics: null,
    dataPath: null,
    missingMarkers: "-99",
    constructs: [],
    paths: [],
    moderations: [],
    hypotheses: [],
    layout: {},
    modelRevision: 0,
    resultRevisions: {},
    resultTimes: {},
    selectedConstruct: null,
    selectedConstructs: [],
    selectedPath: null,
    editingConstruct: null,
    tool: "select",
    fitRequest: 0,
    canvasCommand: null,
    variants: [blankVariant()],
    activeVariant: FIRST_VARIANT,
    variantRevisions: {},
    resultVariants: {},
    past: [],
    future: [],
    validation: null,
    job: null,
    results: [],
    activeResultId: null,
    interpretations: {},
    recommendations: {},
    narrativeText: "",
    narrativeLang: "id",
    projectPath: null,
    projectUuid: null,
    projectRevision: null,
    projectConflict: null,
    autosaveKey: `s-${crypto.randomUUID()}`,
    recovery: [],
    updateInfo: null,
    view: "model",
    error: null,
    notice: null,

    init: async () => {
      if (!subscribed) {
        subscribed = true;
        window.semora.onNotification((notification) => void onNotification(notification));
      }
      const reply = await window.semora.call<Hello>("engine.hello");
      if (reply.ok) {
        set({ engine: "ready", hello: reply.result });
        const upd = await window.semora.call<{
          available: boolean;
          current_version: string;
          latest_version?: string;
          notes?: string;
          installer?: string;
        }>("app.check_update", {});
        if (upd.ok) set({ updateInfo: upd.result });
        const found = await window.semora.call<{ items: RecoveryItem[] }>("project.recovery_list", {});
        if (found.ok) set({ recovery: found.result.items });
        autosaveTimer ??= setInterval(() => void get().autosave(), AUTOSAVE_MS);
      } else set({ engine: "failed", error: toError(reply.error) });
    },

    setMissingMarkers: (value) => set({ missingMarkers: value }),

    importData: async (path, options) => {
      const markers = get()
        .missingMarkers.split(",")
        .map((marker) => marker.trim())
        .filter((marker) => marker.length > 0);
      const dataset = await call<DatasetInfo>("data.import", {
        path,
        missing_markers: markers,
        ...(options?.sheet !== undefined ? { sheet: options.sheet } : {}),
        ...(options?.headerRow !== undefined ? { header_row: options.headerRow } : {}),
      });
      if (!dataset) return;
      const sameColumns =
        get()
          .dataset?.columns.map((c) => c.name)
          .join("\u0000") === dataset.columns.map((c) => c.name).join("\u0000");
      // New data makes earlier results stale for the canvas, even if the model is unchanged.
      set((state) => ({
        dataset,
        sourceDataset: dataset,
        transforms: [],
        demographics: null,
        dataPath: path,
        error: null,
        modelRevision: state.modelRevision + 1,
      }));
      if (!sameColumns) {
        await applyModel([], [], false);
        // Other variants name columns this data does not have, so one empty model remains.
        set({
          past: [],
          future: [],
          variants: [blankVariant()],
          activeVariant: FIRST_VARIANT,
          variantRevisions: {},
        });
      }
    },

    setTransforms: async (transforms) => {
      const source = get().sourceDataset;
      if (!source) return;
      const dataset = await call<DatasetInfo>("data.transform", {
        source_dataset_id: source.dataset_id,
        operations: transforms,
      });
      if (!dataset) return;
      // Changed data makes earlier results stale for the canvas.
      set((state) => ({ dataset, transforms, modelRevision: state.modelRevision + 1 }));
    },

    setDemographics: (demographics) => set({ demographics }),

    setHigherOrder: async (id, children) => {
      const { constructs, paths } = get();
      await applyModel(
        constructs.map((c) => {
          if (c.id !== id) return c;
          const { higher_order: _old, ...rest } = c;
          return children
            ? { ...rest, indicators: [], higher_order: { children, method: "two_stage" as const } }
            : rest;
        }),
        paths,
      );
    },

    setModel: (constructs, paths) => applyModel(constructs, paths),

    autoGroup: async () => {
      const dataset = get().dataset;
      if (!dataset) return;
      remember();
      set({ layout: {} });
      await applyModel(autoGroup(dataset.columns), [], false);
      set((state) => ({ fitRequest: state.fitRequest + 1 }));
    },

    autoLayout: () => {
      remember();
      set((state) => ({
        layout: autoLayout(state.constructs, state.paths),
        fitRequest: state.fitRequest + 1,
      }));
    },

    addConstruct: async (name, indicators, position) => {
      const { constructs, paths, layout } = get();
      const id = uniqueId(name, constructs);
      const construct = withMode({ id, indicators, mode: "reflective" });
      remember();
      set({ layout: { ...layout, [id]: position ?? nextFreePosition(layout) } });
      await applyModel([...constructs, construct], paths, false);
      set({ selectedConstruct: id, selectedPath: null });
      return id;
    },

    addIndicators: async (id, indicators) => {
      const { constructs, paths } = get();
      const used = new Set(constructs.flatMap((construct) => construct.indicators));
      const fresh = indicators.filter((indicator) => !used.has(indicator));
      if (fresh.length === 0) return;
      await applyModel(
        constructs.map((construct) =>
          construct.id === id
            ? withMode({ ...construct, indicators: [...construct.indicators, ...fresh] })
            : construct,
        ),
        paths,
      );
    },

    removeIndicator: async (id, indicator) => {
      const { constructs, paths } = get();
      await applyModel(
        constructs.map((construct) =>
          construct.id === id
            ? withMode({
                ...construct,
                indicators: construct.indicators.filter((i) => i !== indicator),
              })
            : construct,
        ),
        paths,
      );
    },

    renameConstruct: async (id, name) => {
      const { constructs, paths, layout } = get();
      const wanted = name.trim();
      set({ editingConstruct: null });
      if (!wanted || wanted === id) return;
      const next = uniqueId(
        wanted,
        constructs.filter((construct) => construct.id !== id),
      );
      remember();
      const position = layout[id];
      const moved = { ...layout };
      delete moved[id];
      if (position) moved[next] = position;
      set({ layout: moved, selectedConstruct: next });
      await applyModel(
        constructs.map((construct) => (construct.id === id ? { ...construct, id: next } : construct)),
        paths.map((path) => ({
          from: path.from === id ? next : path.from,
          to: path.to === id ? next : path.to,
        })),
        false,
        get().moderations.map((m) => ({
          ...m,
          moderator: m.moderator === id ? next : m.moderator,
          path: m.path.map((end) => (end === id ? next : end)),
        })),
        get().hypotheses.map((h) => ({ ...h, path: h.path?.map((end) => (end === id ? next : end)) })),
      );
      set({ selectedConstruct: next });
    },

    removeConstruct: async (id) => {
      const { constructs, paths } = get();
      await applyModel(
        constructs.filter((construct) => construct.id !== id),
        paths.filter((path) => path.from !== id && path.to !== id),
      );
    },

    setMode: async (id, mode) => {
      const { constructs, paths } = get();
      await applyModel(
        constructs.map((construct) => (construct.id === id ? { ...construct, mode } : construct)),
        paths,
      );
    },

    addPath: async (from, to) => {
      const { constructs, paths } = get();
      if (!from || !to || from === to) return;
      if (paths.some((path) => path.from === from && path.to === to)) return;
      await applyModel(constructs, [...paths, { from, to }]);
    },

    removePath: async (from, to) => {
      const { constructs, paths } = get();
      await applyModel(
        constructs,
        paths.filter((path) => !(path.from === from && path.to === to)),
      );
    },

    addModeration: async (moderator, from, to, method = "two_stage") => {
      const { constructs, paths, moderations } = get();
      if (moderations.some((m) => m.moderator === moderator && m.path[0] === from && m.path[1] === to))
        return;
      const taken = new Set(moderations.map((m) => m.id));
      let n = moderations.length + 1;
      while (taken.has(`M${n}`)) n += 1;
      await applyModel(constructs, paths, true, [
        ...moderations,
        { id: `M${n}`, moderator, path: [from, to], method },
      ]);
    },

    removeModeration: async (id) => {
      const { constructs, paths, moderations } = get();
      await applyModel(
        constructs,
        paths,
        true,
        moderations.filter((m) => m.id !== id),
      );
    },

    setHypotheses: async (hypotheses) => {
      const { constructs, paths, moderations } = get();
      await applyModel(constructs, paths, true, moderations, hypotheses);
    },

    moveConstruct: (id, position) => set((state) => ({ layout: { ...state.layout, [id]: position } })),

    checkpoint: () => remember(),

    undo: async () => {
      const { past, future } = get();
      const target = past[past.length - 1];
      if (!target) return;
      set({ past: past.slice(0, -1), future: [...future, snapshot()] });
      await restore(target);
    },

    redo: async () => {
      const { past, future } = get();
      const target = future[future.length - 1];
      if (!target) return;
      set({ future: future.slice(0, -1), past: [...past, snapshot()] });
      await restore(target);
    },

    selectConstruct: (id) =>
      set((state) => ({
        selectedConstruct: id,
        selectedConstructs: id ? [id] : [],
        selectedPath: id ? null : state.selectedPath,
      })),
    setConstructSelection: (ids) =>
      set((state) => ({
        selectedConstructs: ids,
        selectedConstruct: ids.length === 1 ? (ids[0] ?? null) : null,
        selectedPath: ids.length > 0 ? null : state.selectedPath,
      })),
    alignConstructs: (mode) => {
      const { layout, selectedConstructs } = get();
      const next = alignedLayout(layout, selectedConstructs, mode);
      if (next === layout) return;
      remember();
      set({ layout: next });
    },
    canvas: (kind) => set((state) => ({ canvasCommand: { kind, seq: (state.canvasCommand?.seq ?? 0) + 1 } })),
    selectPath: (path) =>
      set((state) => ({
        selectedPath: path,
        selectedConstruct: path ? null : state.selectedConstruct,
        selectedConstructs: path ? [] : state.selectedConstructs,
      })),
    setEditing: (id) => set({ editingConstruct: id }),
    setTool: (tool) => set({ tool }),

    run: async (kind, settings = {}) => {
      const { dataset, constructs, paths, moderations, hypotheses, job, modelRevision } = get();
      if (!dataset || job) return null;
      set({ error: null, notice: null });
      const demographics = get().demographics;
      const {
        groups: rawGroups,
        pairs: rawPairs,
        model2: rawModel2,
        ...cleanSettings
      } = settings as Record<string, unknown> & {
        groups?: { variable: string; levels: string[] };
        pairs?: { construct: string; indicators: string[]; global_item: string }[];
        model2?: unknown;
      };
      const baseModel = toModelSpec(constructs, paths, moderations, hypotheses);
      const model = rawGroups ? { ...baseModel, groups: rawGroups } : baseModel;
      const params: Record<string, unknown> =
        kind === "pls.redundancy"
          ? { dataset_id: dataset.dataset_id, pairs: rawPairs ?? [], settings: cleanSettings }
          : {
              dataset_id: dataset.dataset_id,
              model,
              ...(rawModel2 ? { model2: rawModel2 } : {}),
              settings: cleanSettings,
              ...(kind === "data.describe" && demographics ? { demographics } : {}),
            };
      const started = await call<{ job_id: string }>(kind, params);
      if (!started) return null;
      jobRevisions.set(started.job_id, modelRevision);
      jobVariants.set(started.job_id, get().activeVariant);
      set({ job: { id: started.job_id, kind, fraction: null, etaSeconds: null } });
      return new Promise((resolve) => waiters.set(started.job_id, resolve));
    },

    cancel: async () => {
      const job = get().job;
      if (job) await call("job.cancel", { job_id: job.id });
    },

    selectResult: (id) => {
      set({ activeResultId: id });
      if (!get().interpretations[id]) void get().evaluateResult(id);
    },
    evaluateResult: async (id) => {
      const res = await call<InterpretResult>("interpret.evaluate", { result_id: id, profile: "hair2022" });
      if (res) {
        set((state) => ({ interpretations: { ...state.interpretations, [id]: res } }));
      }
      await get().loadRecommendations(id, false);
    },
    loadRecommendations: async (id, withWhatIf = false) => {
      const { dataset, constructs, paths, moderations, hypotheses } = get();
      const params: Record<string, unknown> = { result_id: id };
      if (withWhatIf && dataset) {
        params.dataset_id = dataset.dataset_id;
        params.model = toModelSpec(constructs, paths, moderations, hypotheses);
      }
      const rec = await call<RecommendResult>("interpret.recommend", params);
      if (rec) {
        set((state) => ({ recommendations: { ...state.recommendations, [id]: rec } }));
      }
    },
    setNarrativeText: (text) => set({ narrativeText: text }),
    generateNarrative: async (language, apaStrict = true) => {
      const results = variantResults(get());
      if (results.length === 0) return;
      const out = await call<NarrativeResult>("narrative.generate", {
        result_ids: results.map((r) => r.result_id),
        language,
        apa_strict: apaStrict,
      });
      if (out) set({ narrativeText: out.text, narrativeLang: language });
    },
    exportDocx: async (title) => {
      const { narrativeText, narrativeLang } = get();
      const results = variantResults(get());
      const path = await window.semora.saveDocxFile();
      if (!path) return;
      const res = await call<{ path: string }>("export.docx", {
        path,
        title,
        narrative_text: narrativeText,
        language: narrativeLang,
        result_ids: results.map((r) => r.result_id),
      });
      if (res) set({ notice: "narrative.exported" });
    },
    exportXlsx: async () => {
      const results = variantResults(get());
      if (results.length === 0) return;
      const path = await window.semora.saveXlsxFile();
      if (!path) return;
      const res = await call<{ path: string }>("export.xlsx", {
        path,
        result_ids: results.map((r) => r.result_id),
      });
      if (res) set({ notice: "results.exported_xlsx" });
    },
    exportDiagnostics: async (includeData) => {
      const { dataset, constructs, paths } = get();
      const path = await window.semora.saveDiagnosticsFile();
      if (!path) return;
      const res = await call<{ path: string }>("diagnostics.export", {
        path,
        include_data: includeData,
        dataset_id: dataset?.dataset_id ?? null,
        model: { constructs, paths, moderations: get().moderations, hypotheses: get().hypotheses },
      });
      if (res) set({ notice: "diagnostics.exported" });
    },
    saveProject: async (saveAs = false, forceOverwrite = false) => {
      const { projectPath, projectUuid, projectRevision, autosaveKey } = get();
      const target = !saveAs && projectPath ? projectPath : await window.semora.saveProjectFile();
      if (!target) return;
      const reply = await window.semora.call<ProjectSaveResult>("project.save", {
        path: target,
        project_uuid: projectUuid,
        expected_revision: projectRevision,
        overwrite: saveAs || forceOverwrite,
        autosave_key: autosaveKey,
        ...projectContent(),
      });
      if (!reply.ok) {
        if (reply.error.dataCode === "PROJECT_CONFLICT") {
          set({ projectConflict: { path: target }, error: null });
          return;
        }
        set({ error: toError(reply.error) });
        return;
      }
      lastAutosave = "";
      set({
        projectPath: reply.result.path,
        projectUuid: reply.result.project_uuid,
        projectRevision: reply.result.revision,
        projectConflict: null,
        autosaveKey: reply.result.project_uuid,
        notice: "project.saved",
      });
    },
    autosave: async () => {
      const { dataset, constructs, autosaveKey, projectPath, projectRevision, projectUuid } = get();
      if (!dataset && constructs.length === 0) return;
      const content = projectContent();
      const signature = JSON.stringify(content);
      if (signature === lastAutosave) return;
      const reply = await window.semora.call("project.autosave", {
        autosave_key: autosaveKey,
        project_path: projectPath,
        base_revision: projectRevision,
        project_uuid: projectUuid,
        ...content,
      });
      // Autosave is silent: a failure is logged by the engine and retried on the next tick.
      if (reply.ok) lastAutosave = signature;
    },
    recover: async (item) => {
      await get().openProject(item.autosave_path);
      if (get().projectPath !== item.autosave_path) return;
      set({
        // Save goes back to the original file, checked against the revision the user had opened.
        projectPath: item.project_path,
        projectRevision: item.base_revision,
        autosaveKey: item.key,
        recovery: get().recovery.filter((r) => r.key !== item.key),
        notice: "project.recovered",
      });
      lastAutosave = "";
      await get().autosave();
    },
    discardRecovery: async (key) => {
      await window.semora.call("project.recovery_discard", { autosave_key: key });
      set({ recovery: get().recovery.filter((r) => r.key !== key) });
    },
    dismissConflict: () => set({ projectConflict: null }),
    openProject: async (path) => {
      const loaded = await call<
        ProjectOpenResult & {
          source_dataset?: DatasetInfo | null;
          transforms?: TransformOperation[];
          lock_warning?: { user?: string; host?: string } | null;
        }
      >("project.open", { path });
      if (!loaded) return;
      const revs: Record<string, number> = {};
      const times: Record<string, number> = {};
      for (const r of loaded.results) {
        revs[r.result_id] = 1;
        times[r.result_id] = Date.now();
      }
      // Older projects have one model and no variants: that model becomes "Model 1".
      const savedVariants = loaded.model.variants ?? [];
      const active =
        savedVariants.find((v) => v.id === loaded.model.active_variant)?.id ??
        savedVariants[0]?.id ??
        FIRST_VARIANT;
      const variants: ModelVariant[] =
        savedVariants.length > 0
          ? savedVariants
          : [{ ...blankVariant(), ...loaded.model, id: FIRST_VARIANT, name: "Model 1" }];
      const resultVariants: Record<string, string> = {};
      for (const r of loaded.results) {
        resultVariants[r.result_id] = loaded.model.result_variants?.[r.result_id] ?? active;
      }
      // Every variant starts at revision 1, the revision its saved results were drawn at.
      const variantRevisions = Object.fromEntries(variants.map((v) => [v.id, 1]));
      set({
        projectPath: loaded.path,
        projectUuid: loaded.manifest.project_uuid,
        projectRevision: loaded.manifest.revision,
        projectConflict: null,
        autosaveKey: loaded.manifest.project_uuid,
        dataset: loaded.dataset,
        sourceDataset: loaded.source_dataset ?? loaded.dataset,
        transforms: loaded.transforms ?? [],
        demographics: null,
        dataPath: loaded.dataset?.file ?? null,
        constructs: loaded.model.constructs ?? [],
        paths: loaded.model.paths ?? [],
        moderations: loaded.model.moderations ?? [],
        hypotheses: loaded.model.hypotheses ?? [],
        layout: withPositions(
          loaded.model.constructs ?? [],
          loaded.model.paths ?? [],
          loaded.model.layout ?? {},
        ),
        modelRevision: 1,
        variants,
        activeVariant: active,
        variantRevisions,
        resultVariants,
        results: loaded.results,
        activeResultId: loaded.results[0]?.result_id ?? null,
        resultRevisions: revs,
        resultTimes: times,
        interpretations: {},
        recommendations: {},
        narrativeText: loaded.narrative?.text ?? "",
        narrativeLang: loaded.narrative?.language === "en" ? "en" : "id",
        selectedConstruct: null,
        selectedConstructs: [],
        selectedPath: null,
        past: [],
        future: [],
        fitRequest: get().fitRequest + 1,
        notice: loaded.lock_warning ? "project.lock_warning" : "project.opened",
      });
      // Just opened = same as on disk: nothing to autosave until something changes.
      lastAutosave = JSON.stringify(projectContent());
      await validate();
      if (loaded.results[0]) void get().evaluateResult(loaded.results[0].result_id);
    },
    setView: (view) => set({ view }),
    dismiss: () => set({ error: null, notice: null }),

    newProject: () => {
      // The engine, its versions and the recovery list belong to the session, not to a project.
      lastAutosave = "";
      set((state) => ({
        dataset: null,
        sourceDataset: null,
        transforms: [],
        demographics: null,
        dataPath: null,
        constructs: [],
        paths: [],
        moderations: [],
        hypotheses: [],
        layout: {},
        modelRevision: state.modelRevision + 1,
        resultRevisions: {},
        resultTimes: {},
        selectedConstruct: null,
        selectedConstructs: [],
        selectedPath: null,
        editingConstruct: null,
        tool: "select",
        variants: [blankVariant()],
        activeVariant: FIRST_VARIANT,
        variantRevisions: {},
        resultVariants: {},
        past: [],
        future: [],
        validation: null,
        results: [],
        activeResultId: null,
        interpretations: {},
        recommendations: {},
        narrativeText: "",
        narrativeLang: "id",
        projectPath: null,
        projectUuid: null,
        projectRevision: null,
        projectConflict: null,
        autosaveKey: `s-${crypto.randomUUID()}`,
        view: "data",
        error: null,
        notice: "project.created",
      }));
    },

    duplicateVariant: async (name) => {
      const s = get();
      if (s.job) return;
      const taken = new Set(s.variants.map((v) => v.id));
      let n = s.variants.length + 1;
      while (taken.has(`v${n}`)) n += 1;
      const id = `v${n}`;
      const current = snapshot();
      const fresh = Math.max(s.modelRevision, ...Object.values(s.variantRevisions)) + 1;
      set({
        // The copy starts without a draft: Chapter IV is written once it has its own results.
        variants: [...storedVariants(), { id, name: name.trim() || `Model ${n}`, ...current }],
        narrativeText: "",
        variantRevisions: { ...s.variantRevisions, [s.activeVariant]: s.modelRevision },
        activeVariant: id,
        modelRevision: fresh,
        past: [],
        future: [],
      });
      await validate();
    },

    switchVariant: async (id) => {
      const s = get();
      if (id === s.activeVariant || s.job) return;
      const target = s.variants.find((v) => v.id === id);
      if (!target) return;
      const revisions = { ...s.variantRevisions, [s.activeVariant]: s.modelRevision };
      const back = revisions[id] ?? Math.max(s.modelRevision, ...Object.values(revisions)) + 1;
      set({
        variants: storedVariants(),
        variantRevisions: revisions,
        // Each variant keeps its own Chapter IV draft.
        narrativeText: target.narrative?.text ?? "",
        narrativeLang: target.narrative?.language === "en" ? "en" : "id",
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
      await validate();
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
});
