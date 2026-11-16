// Types of the JSON-RPC contract (docs/09-rpc-api.md). The contract itself is generated from the
// JSON Schemas in orchestrator/semora/rpc/schemas/ into ./rpc-schema.ts; this file adds the
// transport types of the preload bridge and short aliases used by the UI.
import type { ConstructSpec, PathSpec, RpcMethods, RpcNotification } from "./rpc-schema";

export type * from "./rpc-schema";

/** Result type of a method, e.g. RpcResult<"pls.run"> = { job_id: string }. */
export type RpcResult<M extends keyof RpcMethods> = RpcMethods[M]["result"];

/** Model as the canvas edits it (ModelSpec v1 without the optional fields). */
export interface ModelSpecDraft {
  version: 1;
  paradigm: "pls";
  constructs: ConstructSpec[];
  paths: PathSpec[];
}

export interface RpcFailure {
  code: number;
  message: string;
  /** Stable application code, e.g. MODEL_CYCLE. */
  dataCode?: string;
  detail?: string | null;
}

export type RpcReply<T = unknown> = { ok: true; result: T } | { ok: false; error: RpcFailure };

/** API exposed to the renderer by the preload script. */
export interface SemoraBridge {
  call<T = unknown>(method: string, params?: Record<string, unknown>): Promise<RpcReply<T>>;
  onNotification(listener: (notification: RpcNotification) => void): () => void;
  /** .semproj passed on the command line at start (file association), once. */
  takePendingProject(): Promise<string | null>;
  /** .semproj opened while the app is already running. */
  onOpenProject(listener: (filePath: string) => void): () => void;
  openDataFile(): Promise<string | null>;
  openProjectFile(): Promise<string | null>;
  saveProjectFile(defaultName?: string): Promise<string | null>;
  saveDocxFile(defaultName?: string): Promise<string | null>;
  saveXlsxFile(defaultName?: string): Promise<string | null>;
  saveDiagnosticsFile(): Promise<string | null>;
  saveExportFile(options: {
    defaultName: string;
    ext: string;
    filterName: string;
    data: string;
    isDataUrl?: boolean;
  }): Promise<string | null>;
}
