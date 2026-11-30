// Preload: the only bridge between the sandboxed renderer and the main process.
import { type IpcRendererEvent, contextBridge, ipcRenderer } from "electron";
import type {
  ContextMenuItem,
  MenuCommand,
  RpcNotification,
  RpcReply,
  SematrixBridge,
} from "../shared/rpc-types";

const bridge: SematrixBridge = {
  setMenuState: (state) => ipcRenderer.send("menu:state", state),
  onMenuCommand: (listener) => {
    const handler = (_event: IpcRendererEvent, command: MenuCommand) => listener(command);
    ipcRenderer.on("menu:command", handler);
    return () => {
      ipcRenderer.removeListener("menu:command", handler);
    };
  },
  showContextMenu: (items: ContextMenuItem[]) =>
    ipcRenderer.invoke("context-menu:show", items) as Promise<string | null>,
  call: <T>(method: string, params?: Record<string, unknown>) =>
    ipcRenderer.invoke("rpc:call", method, params ?? {}) as Promise<RpcReply<T>>,
  onNotification: (listener) => {
    const handler = (_event: IpcRendererEvent, notification: RpcNotification) => listener(notification);
    ipcRenderer.on("rpc:notification", handler);
    return () => {
      ipcRenderer.removeListener("rpc:notification", handler);
    };
  },
  takePendingProject: () => ipcRenderer.invoke("app:take-pending-project") as Promise<string | null>,
  onOpenProject: (listener) => {
    const handler = (_event: IpcRendererEvent, filePath: string) => listener(filePath);
    ipcRenderer.on("app:open-project", handler);
    return () => {
      ipcRenderer.removeListener("app:open-project", handler);
    };
  },
  setDocumentState: (state) => ipcRenderer.send("document:state", state),
  onCloseRequest: (listener) => {
    const handler = () => listener();
    ipcRenderer.on("app:close-request", handler);
    return () => {
      ipcRenderer.removeListener("app:close-request", handler);
    };
  },
  confirmClose: () => ipcRenderer.send("app:confirm-close"),
  onEngineExit: (listener) => {
    const handler = () => listener();
    ipcRenderer.on("engine:exit", handler);
    return () => {
      ipcRenderer.removeListener("engine:exit", handler);
    };
  },
  restartEngine: () => ipcRenderer.invoke("engine:restart") as Promise<void>,
  openDataFile: () => ipcRenderer.invoke("dialog:open-data") as Promise<string | null>,
  openProjectFile: () => ipcRenderer.invoke("dialog:open-project") as Promise<string | null>,
  openProfileFile: () => ipcRenderer.invoke("dialog:open-profile") as Promise<string | null>,
  saveProfileFile: () => ipcRenderer.invoke("dialog:save-profile") as Promise<string | null>,
  pickFolder: () => ipcRenderer.invoke("dialog:pick-folder") as Promise<string | null>,
  installUpdate: () =>
    ipcRenderer.invoke("update:install") as Promise<{ code: string; message: string } | null>,
  saveProjectFile: (defaultName?: string) =>
    ipcRenderer.invoke("dialog:save-project", defaultName) as Promise<string | null>,
  saveDocxFile: (defaultName?: string) =>
    ipcRenderer.invoke("dialog:save-docx", defaultName) as Promise<string | null>,
  saveXlsxFile: (defaultName?: string) =>
    ipcRenderer.invoke("dialog:save-xlsx", defaultName) as Promise<string | null>,
  savePdfFile: (defaultName: string) =>
    ipcRenderer.invoke("dialog:save-pdf", defaultName) as Promise<string | null>,
  examplePath: () => ipcRenderer.invoke("app:example-path") as Promise<string | null>,
  saveDiagnosticsFile: () => ipcRenderer.invoke("dialog:save-diagnostics") as Promise<string | null>,
  saveExportFile: (options) => ipcRenderer.invoke("dialog:save-export", options) as Promise<string | null>,
};

contextBridge.exposeInMainWorld("sematrix", bridge);
