// The store as a user drives it: run again, edit, save, reopen, replace data, close, engine crash
// (audit 2026-11-22: A1, A3, A4, A5, A6, A8, B10, B16, B20). The engine is a fake bridge.
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AnalysisResult, ConstructSpec, DatasetInfo, PathSpec } from "../shared/rpc-types";

interface Call {
  method: string;
  params: Record<string, unknown>;
}

const engine = vi.hoisted(() => {
  const state = {
    calls: [] as { method: string; params: Record<string, unknown> }[],
    reply: {} as Record<string, (params: Record<string, unknown>) => unknown>,
    notify: (() => {}) as (notification: unknown) => void,
    exited: () => {},
    closed: 0,
    restarted: 0,
    savePath: "D:\\kerja\\studi.semproj" as string | null,
  };
  const bridge = {
    call: async (method: string, params: Record<string, unknown> = {}) => {
      state.calls.push({ method, params: JSON.parse(JSON.stringify(params)) });
      const handler = state.reply[method];
      try {
        return { ok: true, result: handler ? handler(params) : {} };
      } catch (e) {
        return { ok: false, error: { code: -1, message: String(e), dataCode: (e as Error).message } };
      }
    },
    onNotification: (listener: (n: unknown) => void) => {
      state.notify = listener;
      return () => {};
    },
    onEngineExit: (listener: () => void) => {
      state.exited = listener;
      return () => {};
    },
    restartEngine: async () => {
      state.restarted += 1;
    },
    confirmClose: () => {
      state.closed += 1;
    },
    saveProjectFile: async () => state.savePath,
    saveDocxFile: async () => "D:\\kerja\\bab4.docx",
    saveXlsxFile: async () => "D:\\kerja\\hasil.xlsx",
  };
  Object.assign(globalThis, { window: { sematrix: bridge } });
  return state;
});

import { currentResults } from "./lib/currency";
import { useStore } from "./store";

const s = () => useStore.getState();
const initial = useStore.getState();

const X: ConstructSpec = { id: "X", indicators: ["x1", "x2"], mode: "reflective" };
const Y: ConstructSpec = { id: "Y", indicators: ["y1"], mode: "single_item" };
const XY: PathSpec = { from: "X", to: "Y" };
const YX: PathSpec = { from: "Y", to: "X" };

function dataset(id: string, names = ["x1", "x2", "y1"]): DatasetInfo {
  return {
    dataset_id: id,
    file: `${id}.csv`,
    rows: 100,
    columns: names.map((name) => ({ name, type: "numeric", missing: 0 })),
    options: {},
  };
}

let files: Record<string, DatasetInfo>;
let jobs: Map<string, Call>;
let results: Map<string, AnalysisResult>;
let disk: Record<string, unknown> | null;
let seq: number;

const callsTo = (method: string) => engine.calls.filter((c) => c.method === method);
const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

/** Run a job and let the fake engine finish it. */
async function runJob(kind: "pls.run" | "pls.bootstrap" | "data.describe" = "pls.run") {
  const pending = s().run(kind);
  await vi.waitFor(() => expect(s().job?.id).toBeTruthy());
  const id = s().job?.id ?? "";
  const call = jobs.get(id);
  seq += 1;
  const result = {
    result_id: `r${seq}`,
    kind,
    created_at: new Date(Date.UTC(2026, 10, 22, 8, seq)).toISOString(),
    // As the engine writes it (normalize.py); without it a result counts as revision 0.
    numbers_revision: 1,
    settings: {},
    tables: {},
    warnings: [],
    inputs: {
      dataset_id: call?.params.dataset_id as string,
      ...(kind === "data.describe" ? {} : { model: call?.params.model }),
    },
  } as unknown as AnalysisResult;
  results.set(result.result_id, result);
  engine.notify({ method: "job.done", params: { job_id: id, result_id: result.result_id } });
  return pending;
}

/** Answer the question the store is asking. */
async function answer(choice: "save" | "proceed" | "cancel") {
  await vi.waitFor(() => expect(s().question).not.toBeNull());
  s().answer(choice);
}

async function readyModel() {
  await s().importData("D:\\kerja\\d1.csv");
  await s().setModel([X, Y], [XY]);
}

beforeEach(async () => {
  vi.useRealTimers();
  useStore.setState(initial, true);
  engine.calls.length = 0;
  engine.closed = 0;
  engine.restarted = 0;
  engine.savePath = "D:\\kerja\\studi.semproj";
  files = {
    "D:\\kerja\\d1.csv": dataset("d1"),
    "D:\\kerja\\d2.csv": dataset("d2"),
    "D:\\kerja\\lain.csv": dataset("lain", ["a", "b"]),
  };
  jobs = new Map();
  results = new Map();
  disk = null;
  seq = 0;
  engine.reply = {
    "engine.hello": () => ({ r_version: "4.4.3", r_packages: {} }),
    "app.check_update": () => ({ available: false }),
    "project.recovery_list": () => ({ items: [] }),
    "data.import": (p) => {
      const found = files[p.path as string];
      if (!found) throw new Error("DATA_FILE_NOT_FOUND");
      return found;
    },
    "model.validate": () => ({ valid: true, errors: [] }),
    "interpret.evaluate": () => ({ profile: "hair2022", summary: { pass: 0, warn: 0, fail: 0 }, tables: {} }),
    "interpret.recommend": () => ({ what_if: [], discriminant: [], sample_size: null }),
    "result.get": (p) => results.get(p.result_id as string),
    "narrative.generate": (p) => ({ language: p.language, text: "DRAF OTOMATIS", spans: [] }),
    "export.docx": (p) => ({ path: p.path }),
    "project.autosave": (p) => ({ autosave_path: `D:\\work\\${p.autosave_key as string}\\autosave.semproj` }),
    "project.save": (p) => {
      disk = JSON.parse(JSON.stringify(p));
      return { path: p.path, project_uuid: "uuid-1", revision: "rev-1" };
    },
    "project.open": (p) => {
      if (!disk) throw new Error("DATA_FILE_NOT_FOUND");
      return {
        path: p.path,
        manifest: { project_uuid: "uuid-1", revision: "rev-1" },
        dataset: Object.values(files).find((d) => d.dataset_id === disk?.dataset_id) ?? null,
        model: disk.model,
        results: (disk.result_ids as string[]).map((id) => results.get(id)),
        narrative: disk.narrative ?? null,
      };
    },
    "session.restore": () => ({ dataset_ids: ["d1"] }),
    "profile.get": () => ({ profile: {}, standard: {}, key: "", error: null }),
  };
  for (const kind of ["pls.run", "pls.bootstrap", "data.describe"]) {
    engine.reply[kind] = (params) => {
      const id = `j${jobs.size + 1}`;
      jobs.set(id, { method: kind, params: JSON.parse(JSON.stringify(params)) });
      return { job_id: id };
    };
  }
  await s().init();
});

describe("A1: Chapter IV uses the newest current run", () => {
  it("sends one result per kind, the newest", async () => {
    await readyModel();
    await runJob();
    const newest = await runJob();
    await s().generateNarrative("id");
    expect(callsTo("narrative.generate").at(-1)?.params.result_ids).toEqual([newest?.result_id]);
  });

  it("leaves out runs of an earlier model", async () => {
    await readyModel();
    await runJob();
    await s().setModel([X, Y], [YX]);
    expect(currentResults(s())).toEqual([]);
  });

  it("keeps descriptives while the data is the same, and marks stale when demographics change", async () => {
    await readyModel();
    const described = await runJob("data.describe");
    await s().setModel([X, Y], [YX]);
    expect(currentResults(s()).map((r) => r.result_id)).toEqual([described?.result_id]);
    s().setDemographics(["group"]);
    expect(currentResults(s())).toEqual([]);
  });
});

describe("A3: stale numbers stay stale", () => {
  it("is still stale after save and reopen", async () => {
    await readyModel();
    await runJob();
    await s().setModel([X, Y], [YX]);
    await s().saveProject();
    await s().openProject("D:\\kerja\\studi.semproj");
    expect(s().results).toHaveLength(1);
    expect(currentResults(s())).toEqual([]);
  });

  it("is current again after undo, and after reopening an unchanged project", async () => {
    await readyModel();
    await runJob();
    await s().setModel([X, Y], [YX]);
    await s().undo();
    expect(currentResults(s())).toHaveLength(1);
    await s().saveProject();
    await s().openProject("D:\\kerja\\studi.semproj");
    expect(currentResults(s())).toHaveLength(1);
  });

  it("is not affected by moving a construct", async () => {
    await readyModel();
    await runJob();
    s().moveConstruct("X", { x: 500, y: 40 });
    expect(currentResults(s())).toHaveLength(1);
  });

  it("treats results saved without inputs as stale", async () => {
    await readyModel();
    const run = await runJob();
    useStore.setState({ results: [{ ...run, inputs: undefined } as AnalysisResult] });
    expect(currentResults(s())).toEqual([]);
  });
});

describe("A4: unsaved work is never dropped silently", () => {
  it("asks before closing; cancel keeps the window", async () => {
    await readyModel();
    expect(s().isDirty()).toBe(true);
    const closing = s().requestClose();
    await answer("cancel");
    await closing;
    expect(engine.closed).toBe(0);
  });

  it("saves, then closes", async () => {
    await readyModel();
    const closing = s().requestClose();
    await answer("save");
    await closing;
    expect(callsTo("project.save")).toHaveLength(1);
    expect(engine.closed).toBe(1);
  });

  it("stays open when the save dialog is cancelled", async () => {
    await readyModel();
    engine.savePath = null;
    const closing = s().requestClose();
    await answer("save");
    await closing;
    expect(engine.closed).toBe(0);
  });

  it("removes the snapshot only on an explicit discard", async () => {
    await readyModel();
    const closing = s().requestClose();
    await answer("proceed");
    await closing;
    expect(callsTo("project.recovery_discard")).toHaveLength(1);
    expect(engine.closed).toBe(1);
  });

  it("does not ask when everything is saved", async () => {
    await readyModel();
    await s().saveProject();
    expect(s().isDirty()).toBe(false);
    await s().requestClose();
    expect(engine.closed).toBe(1);
  });

  it("asks before opening another project and before a new one", async () => {
    await readyModel();
    await s().saveProject();
    await s().setModel([X, Y], [YX]);
    const opening = s().openProject("D:\\kerja\\studi.semproj");
    await answer("cancel");
    await opening;
    expect(s().paths).toEqual([YX]);
    const fresh = s().requestNewProject();
    await answer("cancel");
    await fresh;
    expect(s().dataset).not.toBeNull();
  });
});

describe("A5: replacing data", () => {
  async function savedWithResult() {
    await readyModel();
    await runJob();
    await s().saveProject();
  }

  it("asks first, and cancel changes nothing", async () => {
    await savedWithResult();
    const replacing = s().importData("D:\\kerja\\lain.csv");
    await answer("cancel");
    await replacing;
    expect(s().dataset?.dataset_id).toBe("d1");
    expect(s().results).toHaveLength(1);
    expect(s().constructs).toHaveLength(2);
  });

  it("drops results of the old data and never saves over the old project", async () => {
    await savedWithResult();
    const replacing = s().importData("D:\\kerja\\lain.csv");
    await answer("proceed");
    await replacing;
    expect(s().results).toEqual([]);
    expect(s().constructs).toEqual([]);
    expect(s().projectPath).toBeNull();
    expect(s().projectUuid).toBeNull();
  });

  it("keeps the model when the new file has all of its columns", async () => {
    await savedWithResult();
    const replacing = s().importData("D:\\kerja\\d2.csv");
    await answer("proceed");
    await replacing;
    expect(s().constructs).toEqual([X, Y]);
    expect(s().results).toEqual([]);
  });

  it("changes nothing when the file cannot be read", async () => {
    await savedWithResult();
    await s().importData("D:\\kerja\\tidak-ada.csv");
    expect(s().question).toBeNull();
    expect(s().results).toHaveLength(1);
  });
});

describe("A6: edited Chapter IV", () => {
  it("is not replaced without asking", async () => {
    await readyModel();
    await runJob();
    await s().generateNarrative("id");
    s().setNarrativeText("SUNTINGAN SAYA");
    const regenerating = s().generateNarrative("en");
    await answer("cancel");
    await regenerating;
    expect(s().narrativeText).toBe("SUNTINGAN SAYA");
    expect(s().narrativeLang).toBe("id");
  });

  it("can be brought back after it was replaced", async () => {
    await readyModel();
    await runJob();
    await s().generateNarrative("id");
    s().setNarrativeText("SUNTINGAN SAYA");
    const regenerating = s().generateNarrative("en");
    await answer("proceed");
    await regenerating;
    expect(s().narrativeText).toBe("DRAF OTOMATIS");
    s().restoreNarrative();
    expect(s().narrativeText).toBe("SUNTINGAN SAYA");
  });

  it("stays protected after save and reopen", async () => {
    await readyModel();
    await runJob();
    await s().generateNarrative("id");
    s().setNarrativeText("SUNTINGAN SAYA");
    await s().saveProject();
    await s().openProject("D:\\kerja\\studi.semproj");
    expect(s().narrativeEdited).toBe(true);
  });

  it("B16: the APA choice reaches the DOCX", async () => {
    await readyModel();
    await runJob();
    await s().generateNarrative("id", false);
    await s().exportDocx("Bab IV");
    expect(callsTo("export.docx")[0]?.params.apa_strict).toBe(false);
  });
});

describe("A8: engine crash", () => {
  it("ends the job and says so", async () => {
    await readyModel();
    const pending = s().run("pls.bootstrap");
    await vi.waitFor(() => expect(s().job?.id).toBeTruthy());
    engine.exited();
    expect(await pending).toBeNull();
    expect(s().job).toBeNull();
    expect(s().engine).toBe("failed");
    expect(s().error?.code).toBe("ENGINE_STOPPED");
  });

  it("restores data and results after a restart", async () => {
    await readyModel();
    await runJob();
    engine.exited();
    await s().restartEngine();
    expect(engine.restarted).toBe(1);
    const restore = callsTo("session.restore")[0];
    expect(restore?.params.path).toContain("autosave.semproj");
    expect(restore?.params.results).toHaveLength(1);
    expect(s().engine).toBe("ready");
    expect(s().dataset?.dataset_id).toBe("d1");
  });

  it("does not hang when the job fails before its id arrives", async () => {
    await readyModel();
    engine.reply["pls.run"] = () => {
      engine.notify({ method: "job.failed", params: { job_id: "fast", error: { code: "X", message: "x" } } });
      return { job_id: "fast" };
    };
    expect(await s().run("pls.run")).toBeNull();
    await tick();
    expect(s().job).toBeNull();
  });
});

describe("B10, B20", () => {
  it("renaming a dimension updates its higher-order construct", async () => {
    await readyModel();
    const hoc: ConstructSpec = {
      id: "H",
      indicators: [],
      mode: "reflective",
      higher_order: { children: ["X", "Y"], method: "two_stage" },
    };
    await s().setModel([X, Y, hoc], []);
    await s().renameConstruct("X", "X baru");
    expect(s().constructs.find((c) => c.id === "H")?.higher_order?.children).toEqual(["X baru", "Y"]);
  });

  it("does not switch document while a job runs", async () => {
    await readyModel();
    void s().run("pls.run");
    await vi.waitFor(() => expect(s().job?.id).toBeTruthy());
    await s().importData("D:\\kerja\\d2.csv");
    expect(s().dataset?.dataset_id).toBe("d1");
    expect(s().notice).toBe("project.busy");
  });
});
