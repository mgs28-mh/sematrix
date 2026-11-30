// The open document: saved or not, and every action that could lose work (new, open, close,
// engine restart). Such an action asks first.
import type { StoreApi } from "zustand";
import type { Hello, ModelVariant, ProjectOpenResult, ProjectSaveResult } from "../shared/rpc-types";
import { rememberRecent } from "./lib/recent";
import { emptyDraft, loadedDraft, storedDraft } from "./narrative";
import type { Ask, Call, RecoveryItem, State } from "./store";
import { FIRST_VARIANT, blankVariant, storedVariants, withPositions } from "./variants";

/** What `project.save` and `project.autosave` write (docs/10). */
export function projectContent(s: State): Record<string, unknown> {
  return {
    dataset_id: s.dataset?.dataset_id ?? null,
    source_dataset_id: s.sourceDataset?.dataset_id ?? null,
    transforms: s.transforms,
    model: {
      constructs: s.constructs,
      paths: s.paths,
      covariances: s.covariances,
      moderations: s.moderations,
      hypotheses: s.hypotheses,
      layout: s.layout,
      ...(s.demographics ? { demographics: s.demographics } : {}),
      ...(Object.keys(s.columnRoles).length > 0 ? { column_roles: s.columnRoles } : {}),
      // One unnamed model: the file stays exactly as before variants existed.
      ...(s.variants.length > 1
        ? {
            variants: storedVariants(s),
            active_variant: s.activeVariant,
            result_variants: Object.fromEntries(
              s.results.map((r) => [r.result_id, s.resultVariants[r.result_id] ?? s.activeVariant]),
            ),
          }
        : {}),
    },
    result_ids: s.results.map((r) => r.result_id),
    narrative: storedDraft(s),
  };
}

export function hasUnsavedChanges(s: State): boolean {
  const empty = !s.dataset && s.constructs.length === 0 && s.results.length === 0;
  if (empty && s.savedContent === null) return false;
  return JSON.stringify(projectContent(s)) !== s.savedContent;
}

/** Fields of an empty document; the engine and preferences belong to the session. */
export function blankDocument(): Partial<State> {
  return {
    dataset: null,
    sourceDataset: null,
    transforms: [],
    demographics: null,
    columnRoles: {},
    columnsOpen: false,
    dataPath: null,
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
    variants: [blankVariant()],
    activeVariant: FIRST_VARIANT,
    resultVariants: {},
    past: [],
    future: [],
    validation: null,
    results: [],
    activeResultId: null,
    interpretations: {},
    recommendations: {},
    ...emptyDraft(),
    narrativePrevious: null,
    traceTarget: null,
    resultsPage: "summary",
    projectPath: null,
    projectUuid: null,
    projectRevision: null,
    projectConflict: null,
    savedContent: null,
    lastAutosave: null,
    snapshotPath: null,
    autosaveKey: `s-${crypto.randomUUID()}`,
  };
}

type DocumentActions = Pick<
  State,
  | "isDirty"
  | "requestClose"
  | "requestNewProject"
  | "newProject"
  | "saveProject"
  | "autosave"
  | "openProject"
  | "openExample"
  | "recover"
  | "discardRecovery"
  | "restartEngine"
  | "installUpdate"
>;

export function documentActions(
  set: StoreApi<State>["setState"],
  get: StoreApi<State>["getState"],
  { call, ask, validate }: { call: Call; ask: Ask; validate: () => Promise<void> },
): DocumentActions {
  /** May the document be left? "discard" = its unsaved changes are to be thrown away. */
  async function leave(): Promise<"clean" | "discard" | null> {
    if (!get().isDirty()) return "clean";
    const choice = await ask({ kind: "leave" });
    if (choice === "cancel") return null;
    if (choice === "proceed") return "discard";
    // Saved, but edited again while saving: still not safe to leave.
    return (await get().saveProject()) && !get().isDirty() ? "clean" : null;
  }

  async function dropSnapshot(key: string): Promise<void> {
    await call("project.recovery_discard", { autosave_key: key });
  }

  async function load(path: string): Promise<boolean> {
    const loaded = await call<
      ProjectOpenResult & {
        source_dataset?: State["dataset"];
        transforms?: State["transforms"];
        lock_warning?: { user?: string; host?: string } | null;
      }
    >("project.open", { path });
    if (!loaded) return false;
    // Older projects have one model and no variants: that model becomes "Model 1".
    const saved = loaded.model.variants ?? [];
    const active =
      saved.find((v) => v.id === loaded.model.active_variant)?.id ?? saved[0]?.id ?? FIRST_VARIANT;
    const {
      constructs = [],
      paths = [],
      covariances = [],
      moderations = [],
      hypotheses = [],
      layout = {},
    } = loaded.model;
    const variants: ModelVariant[] =
      saved.length > 0
        ? saved
        : [
            {
              ...blankVariant(),
              constructs,
              paths,
              covariances,
              moderations,
              hypotheses,
              layout,
            },
          ];
    const resultVariants: Record<string, string> = {};
    for (const r of loaded.results)
      resultVariants[r.result_id] = loaded.model.result_variants?.[r.result_id] ?? active;
    set({
      ...blankDocument(),
      projectPath: loaded.path,
      projectUuid: loaded.manifest.project_uuid,
      projectRevision: loaded.manifest.revision,
      autosaveKey: loaded.manifest.project_uuid,
      dataset: loaded.dataset,
      sourceDataset: loaded.source_dataset ?? loaded.dataset,
      transforms: loaded.transforms ?? [],
      demographics: loaded.model.demographics ?? null,
      columnRoles: loaded.model.column_roles ?? {},
      constructs,
      paths,
      covariances,
      moderations,
      hypotheses,
      layout: withPositions(constructs, paths, layout),
      variants,
      activeVariant: active,
      resultVariants,
      results: loaded.results,
      activeResultId: loaded.results[0]?.result_id ?? null,
      ...loadedDraft(loaded.narrative),
      fitRequest: get().fitRequest + 1,
      error: null,
      notice: loaded.lock_warning ? "project.lock_warning" : "project.opened",
    });
    // Just opened = same as on disk.
    const content = JSON.stringify(projectContent(get()));
    set({ savedContent: content, lastAutosave: content });
    await validate();
    const first = loaded.results[0];
    if (first) void get().evaluateResult(first.result_id);
    return true;
  }

  function busy(): boolean {
    if (!get().job) return false;
    set({ notice: "project.busy" });
    return true;
  }

  return {
    isDirty: () => hasUnsavedChanges(get()),

    // The installer replaces the running app, so it counts as closing: the work is asked about.
    installUpdate: async () => {
      if (busy()) return;
      const key = get().autosaveKey;
      const how = await leave();
      if (!how) return;
      const failed = await window.sematrix.installUpdate();
      if (failed) {
        set({ error: failed });
        return;
      }
      if (how === "discard") await dropSnapshot(key);
      window.sematrix.confirmClose();
    },

    requestClose: async () => {
      if (get().job) {
        if ((await ask({ kind: "close_busy" })) === "cancel") return;
        await get().cancel();
      }
      // With a dead engine nothing can be saved; the last snapshot is offered at the next start.
      if (get().engine !== "failed") {
        const key = get().autosaveKey;
        const how = await leave();
        if (!how) return;
        if (how === "discard") await dropSnapshot(key);
      }
      window.sematrix.confirmClose();
    },

    requestNewProject: async () => {
      if (get().engine !== "ready" || busy()) return;
      const key = get().autosaveKey;
      const how = await leave();
      if (!how) return;
      if (how === "discard") await dropSnapshot(key);
      get().newProject();
    },

    newProject: () => set({ ...blankDocument(), view: "data", error: null, notice: "project.created" }),

    openProject: async (path) => {
      if (busy()) return false;
      const key = get().autosaveKey;
      const how = await leave();
      if (!how) return false;
      if (!(await load(path))) return false;
      if (how === "discard") await dropSnapshot(key);
      rememberRecent(path);
      return true;
    },

    openExample: async (path) => {
      if (busy()) return;
      const key = get().autosaveKey;
      const how = await leave();
      if (!how) return;
      if (!(await load(path))) return;
      if (how === "discard") await dropSnapshot(key);
      // A copy: Save must ask for a name, never write over the bundled example.
      set({
        projectPath: null,
        projectUuid: null,
        projectRevision: null,
        autosaveKey: `s-${crypto.randomUUID()}`,
        view: "model",
        notice: "project.example_opened",
      });
    },

    recover: async (item: RecoveryItem) => {
      if (!(await get().openProject(item.autosave_path))) return;
      set({
        // Save goes back to the original file, checked against the revision the user had opened.
        projectPath: item.project_path,
        projectRevision: item.base_revision,
        autosaveKey: item.key,
        // Recovered work is by definition not saved yet.
        savedContent: null,
        lastAutosave: null,
        recovery: get().recovery.filter((r) => r.key !== item.key),
        notice: "project.recovered",
      });
      await get().autosave();
    },

    discardRecovery: async (key) => {
      await dropSnapshot(key);
      set({ recovery: get().recovery.filter((r) => r.key !== key) });
    },

    saveProject: async (saveAs = false, forceOverwrite = false) => {
      const { projectPath, projectUuid, projectRevision, autosaveKey } = get();
      const target = !saveAs && projectPath ? projectPath : await window.sematrix.saveProjectFile();
      if (!target) return false;
      // Taken before the call: an edit made while saving is still unsaved afterwards.
      const content = projectContent(get());
      const reply = await window.sematrix.call<ProjectSaveResult>("project.save", {
        path: target,
        project_uuid: projectUuid,
        expected_revision: projectRevision,
        overwrite: saveAs || forceOverwrite,
        autosave_key: autosaveKey,
        ...content,
      });
      if (!reply.ok) {
        if (reply.error.dataCode === "PROJECT_CONFLICT") {
          set({ projectConflict: { path: target }, error: null });
        } else {
          set({ error: { code: reply.error.dataCode ?? "unknown", message: reply.error.message } });
        }
        return false;
      }
      const written = JSON.stringify(content);
      set({
        projectPath: reply.result.path,
        projectUuid: reply.result.project_uuid,
        projectRevision: reply.result.revision,
        projectConflict: null,
        autosaveKey: reply.result.project_uuid,
        savedContent: written,
        lastAutosave: written,
        snapshotPath: null,
        error: null,
        notice: "project.saved",
      });
      rememberRecent(reply.result.path);
      return true;
    },

    autosave: async () => {
      const s = get();
      if (s.engine !== "ready") return;
      if (!s.isDirty()) {
        // Undone back to what is on disk: the snapshot would only offer a useless recovery.
        if (s.snapshotPath) {
          set({ snapshotPath: null, lastAutosave: s.savedContent });
          await window.sematrix.call("project.recovery_discard", { autosave_key: s.autosaveKey });
        }
        return;
      }
      const content = projectContent(s);
      const signature = JSON.stringify(content);
      if (signature === s.lastAutosave) return;
      const reply = await window.sematrix.call<{ autosave_path: string }>("project.autosave", {
        autosave_key: s.autosaveKey,
        project_path: s.projectPath,
        base_revision: s.projectRevision,
        project_uuid: s.projectUuid,
        ...content,
      });
      // Silent: a failure is logged by the engine and retried on the next tick.
      if (reply.ok && get().autosaveKey === s.autosaveKey)
        set({ lastAutosave: signature, snapshotPath: reply.result.autosave_path });
    },

    restartEngine: async () => {
      set({ engine: "starting", error: null });
      await window.sematrix.restartEngine();
      const hello = await window.sematrix.call<Hello>("engine.hello");
      if (!hello.ok) {
        set({ engine: "failed", error: { code: "ENGINE_STOPPED", message: hello.error.message } });
        return;
      }
      set({ engine: "ready", hello: hello.result });
      const { dataset, results, snapshotPath, projectPath } = get();
      if (!dataset && results.length === 0) return;
      let restored = await window.sematrix.call<{ dataset_ids: string[] }>("session.restore", {
        path: snapshotPath ?? projectPath,
        results,
      });
      // The file is gone or unreadable: at least give the results back.
      if (!restored.ok) restored = await window.sematrix.call("session.restore", { path: null, results });
      const back = restored.ok && (!dataset || restored.result.dataset_ids.includes(dataset.dataset_id));
      if (back) set({ notice: "app.engine_restored" });
      else set({ error: { code: "ENGINE_DATA_LOST", message: "" } });
    },
  };
}
