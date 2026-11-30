// Types of the JSON-RPC contract (docs/09-rpc-api.md). The contract itself is generated from the
// JSON Schemas in orchestrator/sematrix/rpc/schemas/ into ./rpc-schema.ts; this file adds the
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

/** What a native menu item asks the renderer to do (main -> renderer). */
export type MenuCommand =
  | "new-project"
  | "undo"
  | "redo"
  | "diagram-zoom-in"
  | "diagram-zoom-out"
  | "diagram-fit"
  | "open-project"
  | "save-project"
  | "save-project-as"
  | "open-data"
  | "sample-size"
  | "team-profile"
  | "glossary"
  | "tour"
  | "diagnostics"
  | "about"
  | "theme-light"
  | "theme-dark"
  | "density-normal"
  | "density-compact"
  | "lang-id"
  | "lang-en";

export type MenuLabel =
  | "new_project"
  | "undo"
  | "redo"
  | "diagram"
  | "diagram_zoom_in"
  | "diagram_zoom_out"
  | "diagram_fit"
  | "app_zoom"
  | "open_project"
  | "save_project"
  | "save_project_as"
  | "open_data"
  | "quit"
  | "theme"
  | "theme_light"
  | "theme_dark"
  | "density"
  | "density_normal"
  | "density_compact"
  | "language"
  | "zoom_reset"
  | "zoom_in"
  | "zoom_out"
  | "fullscreen"
  | "sample_size"
  | "team_profile"
  | "glossary"
  | "tour"
  | "diagnostics"
  | "about";

/** The renderer owns the preferences and the translations; main only draws them (renderer -> main). */
export interface MenuState {
  theme: "light" | "dark";
  density: "normal" | "compact";
  language: "id" | "en";
  engineReady: boolean;
  /** Model history, for Edit > Undo/Redo (they act on the model, not on text fields). */
  canUndo: boolean;
  canRedo: boolean;
  /** Diagram zoom only makes sense on the Model screen. */
  modelView: boolean;
  labels: Record<MenuLabel, string>;
}

/** The renderer tells main what closing the window would lose (renderer -> main). */
export interface DocumentState {
  dirty: boolean;
  busy: boolean;
  name: string;
}

/** One item in a native OS context menu requested by the renderer. */
export type ContextMenuItem =
  | { type: "separator" }
  | {
      type?: "normal" | "checkbox" | "radio";
      id: string;
      label: string;
      enabled?: boolean;
      checked?: boolean;
    };

/** API exposed to the renderer by the preload script. */
export interface SematrixBridge {
  setMenuState(state: MenuState): void;
  onMenuCommand(listener: (command: MenuCommand) => void): () => void;
  showContextMenu(items: ContextMenuItem[]): Promise<string | null>;
  call<T = unknown>(method: string, params?: Record<string, unknown>): Promise<RpcReply<T>>;
  onNotification(listener: (notification: RpcNotification) => void): () => void;
  /** .semproj passed on the command line at start (file association), once. */
  takePendingProject(): Promise<string | null>;
  /** .semproj opened while the app is already running. */
  onOpenProject(listener: (filePath: string) => void): () => void;
  setDocumentState(state: DocumentState): void;
  /** The user tried to close the window while work would be lost. */
  onCloseRequest(listener: () => void): () => void;
  confirmClose(): void;
  /** The engine stopped without being asked to. */
  onEngineExit(listener: () => void): () => void;
  restartEngine(): Promise<void>;
  openDataFile(): Promise<string | null>;
  openProjectFile(): Promise<string | null>;
  openProfileFile(): Promise<string | null>;
  saveProfileFile(): Promise<string | null>;
  pickFolder(): Promise<string | null>;
  /** Starts the team's installer after the engine checked it; resolves to why it could not. */
  installUpdate(): Promise<{ code: string; message: string } | null>;
  saveProjectFile(defaultName?: string): Promise<string | null>;
  saveDocxFile(defaultName?: string): Promise<string | null>;
  saveXlsxFile(defaultName?: string): Promise<string | null>;
  saveDiagnosticsFile(): Promise<string | null>;
  /** Prints the page on screen to PDF: the path, null when cancelled, "failed" when it could not be written. */
  savePdfFile(defaultName: string): Promise<string | null>;
  /** The bundled example project, or null when it is not there. */
  examplePath(): Promise<string | null>;
  saveExportFile(options: {
    defaultName: string;
    ext: string;
    filterName: string;
    data: string;
    isDataUrl?: boolean;
  }): Promise<string | null>;
}
