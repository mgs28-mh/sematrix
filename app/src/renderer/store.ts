// Application state. All numbers come from the engine; this store only moves them around.
import { create } from "zustand";
import type {
  AnalysisResult,
  ColumnSetting,
  ConstructMode,
  ConstructSpec,
  DatasetInfo,
  Hello,
  InterpretResult,
  JobKind,
  PathSpec,
  RpcFailure,
  RpcNotification,
  SematrixBridge,
  ValidationReport,
  HypothesisSpec,
  TransformOperation,
  CovarianceSpec,
  ModerationMethod,
  ModerationSpec,
  ModelVariant,
  NarrativeSpan,
  ProfileState,
  RpcReply,
  TeamProfile,
  UpdateInfo,
} from "../shared/rpc-types";
import {
  type AlignMode,
  type Point,
  alignedLayout,
  autoLayout,
  indicatorKey,
  nextFreePosition,
} from "./lib/layout";
import { type ColumnRoles, indicatorNames, isIndicator } from "./lib/columns";
import { currentResults } from "./lib/currency";
import {
  autoGroup,
  pruneCovariances,
  pruneHypotheses,
  pruneModerations,
  toModelSpec,
  uniqueId,
} from "./lib/model";
import { documentActions } from "./document";
import { type Draft, emptyDraft, narrativeActions } from "./narrative";
import { FIRST_VARIANT, blankVariant, snapshotOf, variantActions } from "./variants";

declare global {
  interface Window {
    sematrix: SematrixBridge;
    __sematrixSmoke?: (dataPath: string, examplePath?: string) => Promise<unknown>;
    __sematrixView?: (view: string) => Promise<void>;
    __sematrixTheme?: (theme: "light" | "dark") => void;
  }
}

export interface AppError {
  code: string;
  message: string;
}

/** A question the app must ask before it loses or replaces something. */
export type Question =
  | { kind: "leave" }
  | { kind: "close_busy" }
  | { kind: "discard_edit" }
  | { kind: "stale_export" }
  | { kind: "replace_model" }
  | { kind: "replace_syntax" }
  | { kind: "clear_model" }
  | { kind: "replace_data"; file: string; reread: boolean; clearsModel: boolean; canSave: boolean };
export type Choice = "save" | "proceed" | "cancel";
export type Ask = (question: Question) => Promise<Choice>;
export type Call = <T>(method: string, params?: Record<string, unknown>) => Promise<T | null>;

interface RunningJob {
  id: string;
  kind: JobKind;
  fraction: number | null;
  etaSeconds: number | null;
}

export type View = "data" | "model" | "results" | "narrative";
export type Tool = "select" | "path";
export type ResultsPage = "summary" | "compare" | "tables";

/** Results that show on the canvas. */
const CANVAS_KINDS = new Set<JobKind>(["pls.run", "pls.bootstrap", "pls.plsc", "pls.plsc_bootstrap"]);

export interface Snapshot {
  constructs: ConstructSpec[];
  paths: PathSpec[];
  covariances: CovarianceSpec[];
  moderations: ModerationSpec[];
  hypotheses: HypothesisSpec[];
  layout: Record<string, Point>;
}

/** A one-off instruction for the canvas, which owns the zoom (React Flow). */
export type CanvasCommandKind = "zoom-in" | "zoom-out" | "fit";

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
  min_n_required_two_tailed: number;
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

export interface State extends Draft {
  engine: "starting" | "ready" | "failed";
  hello: Hello | null;
  dataset: DatasetInfo | null;
  /** The imported data set; `dataset` is it with `transforms` applied (docs/06). */
  sourceDataset: DatasetInfo | null;
  transforms: TransformOperation[];
  /** Categorical columns for the respondent profile; null = the text columns. */
  demographics: string[] | null;
  /** Confirmed in the import preview; empty = not confirmed (W5.1). */
  columnRoles: ColumnRoles;
  columnsOpen: boolean;
  /** The team profile in use, as the engine read it (W5.2). */
  profile: ProfileState | null;
  /** The step of the tour on screen; null = no tour. */
  tour: number | null;
  /** The start has looked for crash snapshots. */
  startChecked: boolean;
  updateDismissed: boolean;
  dataPath: string | null;
  missingMarkers: string;
  constructs: ConstructSpec[];
  paths: PathSpec[];
  /** Indicator error covariances (`a ~~ b`) for CB-SEM (ADR-047). */
  covariances: CovarianceSpec[];
  /** Moderators on paths (two-stage by default); pruned when their path or moderator goes. */
  moderations: ModerationSpec[];
  /** Stated hypotheses H1..Hn; pruned like moderations. Tested by bootstrapping (docs/08). */
  hypotheses: HypothesisSpec[];
  /** Top-left corner of each construct on the canvas. */
  layout: Record<string, Point>;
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
  /** The edited text that the last regeneration replaced. */
  narrativePrevious: Draft | null;
  /** A table cell to open and mark in Results (from "Asal angka" in Chapter IV). */
  traceTarget: NarrativeSpan | null;
  projectPath: string | null;
  projectUuid: string | null;
  projectRevision: string | null;
  projectConflict: { path: string } | null;
  /** The content on disk; null = never saved. */
  savedContent: string | null;
  /** What the last snapshot holds, and where it is (used to restart the engine). */
  lastAutosave: string | null;
  snapshotPath: string | null;
  question: Question | null;
  /** Names this session's crash snapshot: the project uuid once known, else a session id. */
  autosaveKey: string;
  /** Crash snapshots left by an earlier session, offered once at start. */
  recovery: RecoveryItem[];
  updateInfo: UpdateInfo | null;
  view: View;
  /** What Results shows: the score card, two runs side by side, or the tables of one run. */
  resultsPage: ResultsPage;
  error: AppError | null;
  notice: string | null;

  init: () => Promise<void>;
  /** Import from a button: the column preview follows a new file. */
  importAndReview: (path: string) => Promise<void>;
  setColumnsOpen: (open: boolean) => void;
  applyColumnRoles: (roles: Record<string, ColumnSetting>) => void;
  /** The error is returned, so the dialog that asked can show it. */
  saveProfile: (profile: TeamProfile) => Promise<RpcReply<ProfileState>>;
  importProfile: (path: string) => Promise<RpcReply<ProfileState>>;
  checkUpdate: () => Promise<void>;
  installUpdate: () => Promise<void>;
  setTour: (step: number | null) => void;
  /** Replace the model by parsed lavaan syntax; resolves to the reason it did not. */
  importSyntax: (syntax: string) => Promise<AppError | null>;
  setMissingMarkers: (value: string) => void;
  importData: (
    path: string,
    options?: { sheet?: string; headerRow?: number; reread?: boolean },
  ) => Promise<void>;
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
  /** The variable label drawn on the canvas instead of the id; empty clears it. Numbers do not depend on it. */
  setConstructLabel: (id: string, label: string) => Promise<void>;
  addPath: (from: string, to: string) => Promise<void>;
  removePath: (from: string, to: string) => Promise<void>;
  addCovariance: (a: string, b: string) => Promise<void>;
  removeCovariance: (a: string, b: string) => Promise<void>;
  addModeration: (moderator: string, from: string, to: string, method?: ModerationMethod) => Promise<void>;
  removeModeration: (id: string) => Promise<void>;
  setHypotheses: (hypotheses: HypothesisSpec[]) => Promise<void>;
  moveConstruct: (id: string, position: Point) => void;
  /** Put an indicator box at `position` (top-left on the canvas), relative to its construct. */
  moveIndicator: (indicator: string, position: Point) => void;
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
  showSource: (span: NarrativeSpan) => void;
  clearTrace: () => void;
  restoreNarrative: () => void;
  answer: (choice: Choice) => void;
  isDirty: () => boolean;
  requestClose: () => Promise<void>;
  requestNewProject: () => Promise<void>;
  restartEngine: () => Promise<void>;
  generateNarrative: (language: "id" | "en", apaStrict?: boolean) => Promise<void>;
  exportDocx: (title: string) => Promise<void>;
  exportXlsx: () => Promise<void>;
  exportDiagnostics: (includeData: boolean) => Promise<void>;
  saveProject: (saveAs?: boolean, forceOverwrite?: boolean) => Promise<boolean>;
  dismissConflict: () => void;
  openProject: (path: string) => Promise<boolean>;
  openExample: (path: string) => Promise<void>;
  exportPdf: () => Promise<void>;
  setResultsPage: (page: ResultsPage) => void;
  showSummary: () => void;
  clearModel: () => Promise<void>;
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

const waiters = new Map<string, (result: AnalysisResult | null) => void>();
/** Jobs that ended before `run` learned their id. */
const early = new Map<string, AnalysisResult | null>();
let answerQuestion: ((choice: Choice) => void) | null = null;
let subscribed = false;
let autosaveTimer: ReturnType<typeof setInterval> | null = null;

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
    const reply = await window.sematrix.call<T>(method, params);
    if (reply.ok) return reply.result;
    set({ error: toError(reply.error) });
    return null;
  }

  /** A changed profile changes every mark, so the marks are read again. */
  function adoptProfile(state: ProfileState): void {
    set({ profile: state, interpretations: {}, recommendations: {} });
    const active = get().activeResultId;
    if (active) void get().evaluateResult(active);
  }

  function ask(question: Question): Promise<Choice> {
    // A newer question cancels the one on screen.
    answerQuestion?.("cancel");
    return new Promise((resolve) => {
      answerQuestion = resolve;
      set({ question });
    });
  }

  function onEngineExit(): void {
    for (const resolve of waiters.values()) resolve(null);
    waiters.clear();
    jobVariants.clear();
    set({
      engine: "failed",
      job: null,
      notice: null,
      error: { code: "ENGINE_STOPPED", message: "" },
    });
  }

  async function validate(): Promise<void> {
    const { constructs, paths, covariances, moderations, hypotheses } = get();
    if (constructs.length === 0) {
      set({ validation: null });
      return;
    }
    const model = toModelSpec(constructs, paths, moderations, hypotheses, covariances);
    const reply = await window.sematrix.call<ValidationReport>("model.validate", { model });
    // Ignore the answer if the model changed while we were waiting.
    if (
      reply.ok &&
      get().constructs === constructs &&
      get().paths === paths &&
      get().covariances === covariances &&
      get().moderations === moderations &&
      get().hypotheses === hypotheses
    ) {
      set({ validation: reply.result });
    }
  }

  function snapshot(): Snapshot {
    return snapshotOf(get());
  }

  function remember(): void {
    set((state) => ({ past: [...state.past, snapshot()].slice(-HISTORY_LIMIT), future: [] }));
  }

  async function restore(target: Snapshot): Promise<void> {
    const known = new Set(target.constructs.map((construct) => construct.id));
    set((state) => ({
      constructs: target.constructs,
      paths: target.paths,
      covariances: target.covariances ?? [],
      moderations: target.moderations,
      hypotheses: target.hypotheses,
      layout: target.layout,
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
        const variant = jobVariants.get(jobId) ?? get().activeVariant;
        set((state) => ({
          results: [done, ...state.results],
          resultVariants: { ...state.resultVariants, [done.result_id]: variant },
          activeResultId: done.result_id,
          // PLSpredict has nothing to draw on the canvas, so show its tables.
          // Runs the canvas cannot draw open their tables.
          ...(CANVAS_KINDS.has(done.kind)
            ? { resultsPage: "summary" as const }
            : { view: "results" as const, resultsPage: "tables" as const }),
          notice: (done.warnings?.length ?? 0) > 0 ? "results.has_warnings" : state.notice,
        }));
        void get().evaluateResult(done.result_id);
      }
    } else if (notification.method === "job.failed") {
      const error = notification.params.error;
      if (error?.code === "JOB_CANCELLED") set({ notice: "run.cancelled" });
      else set({ error: { code: error?.code ?? "unknown", message: error?.message ?? "" } });
    }
    jobVariants.delete(jobId);
    if (get().job?.id === jobId) set({ job: null });
    const waiter = waiters.get(jobId);
    if (waiter) {
      waiters.delete(jobId);
      waiter(result);
    } else if (get().job?.id === "") {
      early.set(jobId, result);
    }
    // A finished run is the work that costs most to lose.
    if (result) void get().autosave();
  }

  /** Apply a model change. `record` is false when the caller already made a checkpoint. */
  async function applyModel(
    constructs: ConstructSpec[],
    paths: PathSpec[],
    record = true,
    wanted: ModerationSpec[] = get().moderations,
    wantedHypotheses: HypothesisSpec[] = get().hypotheses,
    wantedCovariances: CovarianceSpec[] = get().covariances,
  ): Promise<void> {
    if (record) remember();
    const moderations = pruneModerations(wanted, constructs, paths);
    const hypotheses = pruneHypotheses(wantedHypotheses, paths, moderations);
    const covariances = pruneCovariances(wantedCovariances, constructs);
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
      // Indicators the user moved keep their spot while they stay in this construct.
      for (const indicator of construct.indicators) {
        const key = indicatorKey(construct.id, indicator);
        const offset = previous[key];
        if (offset) layout[key] = offset;
      }
    }
    set((state) => {
      const path = state.selectedPath;
      const pathStillThere = path !== null && paths.some((p) => p.from === path.from && p.to === path.to);
      return {
        constructs,
        paths,
        covariances,
        moderations,
        hypotheses,
        layout,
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
    columnRoles: {},
    columnsOpen: false,
    profile: null,
    tour: null,
    startChecked: false,
    updateDismissed: false,
    dataPath: null,
    missingMarkers: "-99",
    constructs: [],
    paths: [],
    covariances: [],
    moderations: [],
    hypotheses: [],
    layout: {},
    selectedConstruct: null,
    selectedConstructs: [],
    selectedPath: null,
    editingConstruct: null,
    tool: "select",
    fitRequest: 0,
    canvasCommand: null,
    variants: [blankVariant()],
    activeVariant: FIRST_VARIANT,
    resultVariants: {},
    past: [],
    future: [],
    validation: null,
    job: null,
    results: [],
    activeResultId: null,
    interpretations: {},
    recommendations: {},
    ...emptyDraft(),
    narrativePrevious: null,
    traceTarget: null,
    projectPath: null,
    projectUuid: null,
    projectRevision: null,
    projectConflict: null,
    savedContent: null,
    lastAutosave: null,
    snapshotPath: null,
    question: null,
    autosaveKey: `s-${crypto.randomUUID()}`,
    recovery: [],
    updateInfo: null,
    view: "model",
    resultsPage: "summary",
    error: null,
    notice: null,

    init: async () => {
      if (!subscribed) {
        subscribed = true;
        window.sematrix.onNotification((notification) => void onNotification(notification));
        window.sematrix.onEngineExit(onEngineExit);
      }
      const reply = await window.sematrix.call<Hello>("engine.hello");
      if (reply.ok) {
        set({ engine: "ready", hello: reply.result });
        const team = await window.sematrix.call<ProfileState>("profile.get", {});
        if (team.ok) set({ profile: team.result });
        // A release share can be slow, so the start does not wait for it.
        void get().checkUpdate();
        const found = await window.sematrix.call<{ items: RecoveryItem[] }>("project.recovery_list", {});
        if (found.ok) set({ recovery: found.result.items });
        set({ startChecked: true });
        autosaveTimer ??= setInterval(() => void get().autosave(), AUTOSAVE_MS);
      } else set({ engine: "failed", error: toError(reply.error) });
    },

    setMissingMarkers: (value) => set({ missingMarkers: value }),

    checkUpdate: async () => {
      const reply = await window.sematrix.call<UpdateInfo>("app.check_update", {});
      if (reply.ok) set({ updateInfo: reply.result, updateDismissed: false });
    },

    saveProfile: async (profile) => {
      const reply = await window.sematrix.call<ProfileState>("profile.save", { profile });
      if (reply.ok) {
        adoptProfile(reply.result);
        void get().checkUpdate();
      }
      return reply;
    },

    importProfile: async (path) => {
      const reply = await window.sematrix.call<ProfileState>("profile.import", { path });
      if (reply.ok) {
        adoptProfile(reply.result);
        void get().checkUpdate();
      }
      return reply;
    },

    setTour: (step) => set({ tour: step }),

    importAndReview: async (path) => {
      const before = get().sourceDataset?.dataset_id;
      await get().importData(path);
      const after = get().sourceDataset?.dataset_id;
      if (after && after !== before) set({ columnsOpen: true, view: "data" });
    },

    setColumnsOpen: (open) => set({ columnsOpen: open }),

    applyColumnRoles: (roles) =>
      set({
        columnRoles: roles,
        columnsOpen: false,
        demographics: Object.entries(roles)
          .filter(([, setting]) => setting.role === "demographic")
          .map(([name]) => name),
      }),

    importSyntax: async (syntax) => {
      const reply = await window.sematrix.call<{
        constructs: ConstructSpec[];
        paths: PathSpec[];
        covariances?: CovarianceSpec[];
      }>("model.from_lavaan", {
        syntax,
        // A SIMPLIS range (RD1-RD4) runs over the columns in their order, as LISREL reads it.
        columns: get().dataset?.columns.map((column) => column.name) ?? [],
      });
      if (!reply.ok) return toError(reply.error);
      const { constructs, paths, covariances = [] } = reply.result;
      const numeric = new Set(
        get()
          .dataset?.columns.filter((column) => column.type === "numeric")
          .map((column) => column.name),
      );
      const unknown = constructs.flatMap((c) => c.indicators).filter((name) => !numeric.has(name));
      if (unknown.length > 0) return { code: "MODEL_SYNTAX_COLUMNS", message: unknown.join(", ") };
      if (get().constructs.length > 0 && (await ask({ kind: "replace_syntax" })) === "cancel")
        return { code: "CANCELLED", message: "" };
      await applyModel(constructs, paths, true, [], get().hypotheses, covariances);
      set((state) => ({ fitRequest: state.fitRequest + 1 }));
      return null;
    },

    importData: async (path, options) => {
      if (get().job) {
        set({ notice: "project.busy" });
        return;
      }
      const markers = get()
        .missingMarkers.split(",")
        .map((marker) => marker.trim())
        .filter((marker) => marker.length > 0);
      // Read first: a file that cannot be read changes nothing and asks nothing.
      const dataset = await call<DatasetInfo>("data.import", {
        path,
        missing_markers: markers,
        ...(options?.sheet !== undefined ? { sheet: options.sheet } : {}),
        ...(options?.headerRow !== undefined ? { header_row: options.headerRow } : {}),
      });
      if (!dataset) return;
      const before = get();
      if (before.sourceDataset?.dataset_id === dataset.dataset_id) {
        set({ dataPath: path, error: null });
        return;
      }
      const reread = options?.reread === true || path === before.dataPath;
      const models = [
        before.constructs,
        ...before.variants.filter((v) => v.id !== before.activeVariant).map((v) => v.constructs),
      ];
      const names = new Set(dataset.columns.map((column) => column.name));
      const clearsModel = models.flat().some((c) => c.indicators.some((i) => !names.has(i)));
      const hasWork =
        models.some((m) => m.length > 0) ||
        before.results.length > 0 ||
        before.narrativeText !== "" ||
        before.transforms.length > 0;
      const oldKey = before.autosaveKey;
      let discarded = false;
      if (hasWork) {
        const canSave = get().isDirty();
        const choice = await ask({ kind: "replace_data", file: dataset.file, reread, clearsModel, canSave });
        if (choice === "cancel") return;
        if (choice === "save" && !(await get().saveProject())) return;
        discarded = choice === "proceed" && canSave && !reread;
      }
      set((state) => ({
        dataset,
        sourceDataset: dataset,
        transforms: [],
        demographics: reread && Object.keys(state.columnRoles).length > 0 ? state.demographics : null,
        columnRoles: reread ? state.columnRoles : {},
        dataPath: path,
        error: null,
        results: [],
        resultVariants: {},
        activeResultId: null,
        interpretations: {},
        recommendations: {},
        ...emptyDraft(),
        narrativePrevious: null,
        traceTarget: null,
        variants: state.variants.map(({ narrative: _old, ...variant }) => variant),
        past: [],
        future: [],
        // Another file is another document: Save must never write it over the old project.
        ...(reread
          ? {}
          : {
              projectPath: null,
              projectUuid: null,
              projectRevision: null,
              savedContent: null,
              lastAutosave: null,
              snapshotPath: null,
              autosaveKey: `s-${crypto.randomUUID()}`,
            }),
      }));
      if (clearsModel) {
        await applyModel([], [], false);
        // Other variants name columns this data does not have, so one empty model remains.
        set({ variants: [blankVariant()], activeVariant: FIRST_VARIANT });
      }
      if (discarded) await call("project.recovery_discard", { autosave_key: oldKey });
      await get().autosave();
    },

    setTransforms: async (transforms) => {
      const source = get().sourceDataset;
      if (!source || get().job) return;
      const dataset = await call<DatasetInfo>("data.transform", {
        source_dataset_id: source.dataset_id,
        operations: transforms,
      });
      if (!dataset) return;
      // The data set gets a new id, so results of the old one stop being current.
      set({ dataset, transforms });
      await get().autosave();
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
      if (get().constructs.length > 0 && (await ask({ kind: "replace_model" })) === "cancel") return;
      remember();
      set({ layout: {} });
      const roles = get().columnRoles;
      await applyModel(autoGroup(dataset.columns.filter((c) => isIndicator(c, roles))), [], false);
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
      for (const indicator of constructs.find((construct) => construct.id === id)?.indicators ?? []) {
        const offset = moved[indicatorKey(id, indicator)];
        delete moved[indicatorKey(id, indicator)];
        if (offset) moved[indicatorKey(next, indicator)] = offset;
      }
      set({ layout: moved, selectedConstruct: next });
      await applyModel(
        constructs.map((construct) => ({
          ...construct,
          id: construct.id === id ? next : construct.id,
          ...(construct.higher_order
            ? {
                higher_order: {
                  ...construct.higher_order,
                  children: construct.higher_order.children.map((kid) => (kid === id ? next : kid)),
                },
              }
            : {}),
        })),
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
        constructs
          .filter((construct) => construct.id !== id)
          .map((construct) =>
            construct.higher_order?.children.includes(id)
              ? {
                  ...construct,
                  higher_order: {
                    ...construct.higher_order,
                    children: construct.higher_order.children.filter((kid) => kid !== id),
                  },
                }
              : construct,
          ),
        paths.filter((path) => path.from !== id && path.to !== id),
      );
    },

    setConstructLabel: async (id, label) => {
      const { constructs, paths } = get();
      const wanted = label.trim();
      const current = constructs.find((construct) => construct.id === id);
      if (!current || (current.label ?? "") === wanted) return;
      await applyModel(
        constructs.map((construct) => {
          if (construct.id !== id) return construct;
          const { label: _old, ...rest } = construct;
          return wanted ? { ...rest, label: wanted } : rest;
        }),
        paths,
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

    addCovariance: async (a, b) => {
      const { constructs, paths, moderations, hypotheses, covariances } = get();
      if (!a || !b || a === b) return;
      if (covariances.some((c) => (c.a === a && c.b === b) || (c.a === b && c.b === a))) return;
      await applyModel(constructs, paths, true, moderations, hypotheses, [...covariances, { a, b }]);
    },

    removeCovariance: async (a, b) => {
      const { constructs, paths, moderations, hypotheses, covariances } = get();
      await applyModel(
        constructs,
        paths,
        true,
        moderations,
        hypotheses,
        covariances.filter((c) => !((c.a === a && c.b === b) || (c.a === b && c.b === a))),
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

    moveIndicator: (indicator, position) =>
      set((state) => {
        const owner = state.constructs.find((construct) => construct.indicators.includes(indicator));
        const at = owner && state.layout[owner.id];
        if (!owner || !at) return {};
        const offset = { x: position.x - at.x, y: position.y - at.y };
        return { layout: { ...state.layout, [indicatorKey(owner.id, indicator)]: offset } };
      }),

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
      const { dataset, constructs, paths, covariances, moderations, hypotheses, job, engine, activeVariant } =
        get();
      if (!dataset || job || engine !== "ready") return null;
      // Set before the first await, so a second click cannot start a second job.
      set({ error: null, notice: null, job: { id: "", kind, fraction: null, etaSeconds: null } });
      early.clear();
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
      const baseModel = toModelSpec(constructs, paths, moderations, hypotheses, covariances);
      const model = rawGroups ? { ...baseModel, groups: rawGroups } : baseModel;
      const describeScope = () => {
        // With a model, its indicators are described, not every numeric column (codes, ids).
        const inModel = [...new Set(constructs.flatMap((c) => c.indicators))];
        const columns =
          inModel.length > 0 ? inModel : (indicatorNames(dataset.columns, get().columnRoles) ?? []);
        return { ...(columns.length > 0 ? { columns } : {}), ...(demographics ? { demographics } : {}) };
      };
      const params: Record<string, unknown> =
        kind === "pls.redundancy"
          ? { dataset_id: dataset.dataset_id, pairs: rawPairs ?? [], settings: cleanSettings }
          : {
              dataset_id: dataset.dataset_id,
              model,
              ...(rawModel2 ? { model2: rawModel2 } : {}),
              settings: cleanSettings,
              ...(kind === "data.describe" ? describeScope() : {}),
            };
      // The engine can die during a long run; a restart reads the data back from this snapshot.
      await get().autosave();
      const started = await call<{ job_id: string }>(kind, params);
      // The engine stopped meanwhile (onEngineExit cleared the job).
      if (get().job?.id !== "") return null;
      if (!started || early.has(started.job_id)) {
        set({ job: null });
        return started ? (early.get(started.job_id) ?? null) : null;
      }
      jobVariants.set(started.job_id, activeVariant);
      set({ job: { id: started.job_id, kind, fraction: null, etaSeconds: null } });
      return new Promise((resolve) => waiters.set(started.job_id, resolve));
    },

    cancel: async () => {
      const job = get().job;
      if (job?.id) await call("job.cancel", { job_id: job.id });
    },

    clearModel: async () => {
      if ((await ask({ kind: "clear_model" })) === "cancel") return;
      await applyModel([], []);
    },
    setResultsPage: (page) => set({ resultsPage: page, traceTarget: null }),
    showSummary: () => set({ view: "results", resultsPage: "summary", traceTarget: null }),

    selectResult: (id) => {
      set({ activeResultId: id, resultsPage: "tables" });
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
      const inputs = get().results.find((r) => r.result_id === id)?.inputs;
      const params: Record<string, unknown> = { result_id: id };
      // What-if refits the model of that result, which need not be the one on the canvas.
      if (withWhatIf && inputs?.model) {
        params.dataset_id = inputs.dataset_id;
        params.model = inputs.model;
      }
      const rec = await call<RecommendResult>("interpret.recommend", params);
      if (rec) {
        set((state) => ({ recommendations: { ...state.recommendations, [id]: rec } }));
      }
    },
    showSource: (span) => {
      set({ activeResultId: span.result_id, traceTarget: span, view: "results", resultsPage: "tables" });
      // Two frames: one for Results to mount, one for the table to render the marked cell.
      requestAnimationFrame(() =>
        requestAnimationFrame(() =>
          document.querySelector("td.traced")?.scrollIntoView({ block: "center", inline: "nearest" }),
        ),
      );
      if (!get().interpretations[span.result_id]) void get().evaluateResult(span.result_id);
    },
    clearTrace: () => set({ traceTarget: null }),
    exportXlsx: async () => {
      const results = currentResults(get());
      if (results.length === 0) {
        set({ notice: "results.none_current" });
        return;
      }
      const path = await window.sematrix.saveXlsxFile();
      if (!path) return;
      const res = await call<{ path: string }>("export.xlsx", {
        path,
        result_ids: results.map((r) => r.result_id),
      });
      if (res) set({ notice: "results.exported_xlsx" });
    },
    exportDiagnostics: async (includeData) => {
      const { dataset, constructs, paths } = get();
      const path = await window.sematrix.saveDiagnosticsFile();
      if (!path) return;
      const res = await call<{ path: string }>("diagnostics.export", {
        path,
        include_data: includeData,
        dataset_id: dataset?.dataset_id ?? null,
        model: {
          constructs,
          paths,
          covariances: get().covariances,
          moderations: get().moderations,
          hypotheses: get().hypotheses,
        },
      });
      if (res) set({ notice: "diagnostics.exported" });
    },
    dismissConflict: () => set({ projectConflict: null }),
    answer: (choice) => {
      const resolve = answerQuestion;
      answerQuestion = null;
      set({ question: null });
      resolve?.(choice);
    },
    setView: (view) => set({ view }),
    dismiss: () => set({ error: null, notice: null }),

    ...documentActions(set, get, { call, ask, validate }),
    ...narrativeActions(set, get, { call, ask }),
    ...variantActions(set, get, { validate }),
  };
});
