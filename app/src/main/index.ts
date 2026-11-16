// Electron main process: window, IPC bridge to the sidecar, file dialog.
import { existsSync, writeFileSync } from "node:fs";
import path from "node:path";
import { BrowserWindow, Menu, app, dialog, ipcMain, nativeTheme, session } from "electron";
import { engineLaunch } from "./engine";
import { RotatingLog } from "./log";
import { Sidecar } from "./sidecar";

const devUrl = process.env.SEMORA_DEV_URL;
const smoke = process.env.SEMORA_SMOKE === "1";
const repoRoot = path.resolve(app.getAppPath(), "..");
const devCache = path.join(repoRoot, ".cache");

// In development keep Chromium's profile and the engine's job files inside the repo (.cache is
// git-ignored), so nothing accumulates on drive C. The installed app uses %APPDATA%\SEMora and
// %LOCALAPPDATA%\SEMora\tmp (docs/13).
if (!app.isPackaged) {
  app.setPath("userData", path.join(devCache, "userdata"));
}
// ADR-027: %APPDATA%\SEMora\logs when installed, <repo>\.cache\logs in development.
const logDir = app.isPackaged
  ? path.join(app.getPath("appData"), "SEMora", "logs")
  : path.join(devCache, "logs");
const mainLog = new RotatingLog(logDir);
const sidecar = new Sidecar(
  engineLaunch({ packaged: app.isPackaged, repoRoot, resourcesPath: process.resourcesPath, logDir }),
  (level, message) => mainLog.write(level, message),
);
mainLog.write("info", `SEMora ${app.getVersion()} starting (packaged: ${app.isPackaged})`);
process.on("uncaughtException", (error) =>
  mainLog.write("error", `uncaught: ${error.stack ?? error.message}`),
);
let window: BrowserWindow | null = null;

/** A .semproj given on the command line (double-click via the NSIS file association). */
function projectFromArgv(argv: string[]): string | null {
  const hit = argv.slice(1).find((arg) => arg.toLowerCase().endsWith(".semproj") && existsSync(arg));
  return hit ? path.resolve(hit) : null;
}
let pendingProject = app.isPackaged ? projectFromArgv(process.argv) : null;

function createWindow(): BrowserWindow {
  const win = new BrowserWindow({
    width: 1360,
    height: 860,
    minWidth: 1000,
    minHeight: 640,
    title: "SEMora",
    backgroundColor: nativeTheme.shouldUseDarkColors ? "#111413" : "#e6eae8",
    webPreferences: {
      preload: path.join(__dirname, "..", "preload", "index.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  // The renderer never navigates away and never opens other windows.
  win.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  if (!devUrl) win.webContents.on("will-navigate", (event) => event.preventDefault());
  if (devUrl) {
    void win.loadURL(devUrl);
  } else {
    void win.loadFile(path.join(app.getAppPath(), "dist", "index.html"));
  }
  return win;
}

function registerIpc(): void {
  ipcMain.handle("rpc:call", (_event, method: unknown, params: unknown) => {
    if (typeof method !== "string") throw new Error("method must be a string");
    return sidecar.call(method, (params ?? {}) as Record<string, unknown>);
  });
  // The renderer asks once the engine is ready, so an early double-click is not lost.
  ipcMain.handle("app:take-pending-project", () => {
    const taken = pendingProject;
    pendingProject = null;
    return taken;
  });
  ipcMain.handle("dialog:open-data", async () => {
    if (!window) return null;
    const picked = await dialog.showOpenDialog(window, {
      properties: ["openFile"],
      filters: [{ name: "Data (CSV, Excel, SPSS)", extensions: ["csv", "txt", "xlsx", "xls", "sav"] }],
    });
    return picked.canceled ? null : (picked.filePaths[0] ?? null);
  });
  ipcMain.handle("dialog:open-project", async () => {
    if (!window) return null;
    const picked = await dialog.showOpenDialog(window, {
      properties: ["openFile"],
      filters: [{ name: "SEMora Project", extensions: ["semproj"] }],
    });
    return picked.canceled ? null : (picked.filePaths[0] ?? null);
  });
  /** Save dialog; in smoke mode the file goes straight to the smoke output folder. */
  async function pickSavePath(
    defaultName: string,
    filters: { name: string; extensions: string[] }[],
  ): Promise<string | null> {
    if (smoke) return path.join(process.env.SEMORA_SMOKE_OUT ?? app.getPath("temp"), defaultName);
    if (!window) return null;
    const picked = await dialog.showSaveDialog(window, { defaultPath: defaultName, filters });
    return picked.canceled ? null : (picked.filePath ?? null);
  }
  ipcMain.handle("dialog:save-project", (_event, defaultName?: string) =>
    pickSavePath(defaultName || "project.semproj", [{ name: "SEMora Project", extensions: ["semproj"] }]),
  );
  ipcMain.handle("dialog:save-docx", (_event, defaultName?: string) =>
    pickSavePath(defaultName || "bab4-semora.docx", [{ name: "Word Document", extensions: ["docx"] }]),
  );
  ipcMain.handle("dialog:save-diagnostics", async () => {
    if (!window) return null;
    const stamp = new Date().toISOString().slice(0, 10);
    const picked = await dialog.showSaveDialog(window, {
      defaultPath: `semora-diagnostik-${stamp}.zip`,
      filters: [{ name: "ZIP", extensions: ["zip"] }],
    });
    return picked.canceled ? null : (picked.filePath ?? null);
  });
  ipcMain.handle("dialog:save-xlsx", (_event, defaultName?: string) =>
    pickSavePath(defaultName || "hasil-semora.xlsx", [{ name: "Excel Workbook", extensions: ["xlsx"] }]),
  );
  ipcMain.handle(
    "dialog:save-export",
    async (
      _event,
      options: { defaultName: string; ext: string; filterName: string; data: string; isDataUrl?: boolean },
    ) => {
      if (!window) return null;
      const picked = await dialog.showSaveDialog(window, {
        defaultPath: options.defaultName,
        filters: [{ name: options.filterName, extensions: [options.ext] }],
      });
      if (picked.canceled || !picked.filePath) return null;
      if (options.isDataUrl) {
        const base64 = options.data.split(",")[1] ?? "";
        writeFileSync(picked.filePath, Buffer.from(base64, "base64"));
      } else {
        writeFileSync(picked.filePath, options.data, "utf8");
      }
      return picked.filePath;
    },
  );
  sidecar.onNotification((notification) => {
    window?.webContents.send("rpc:notification", notification);
  });
}

/** UI review screenshots (SEMORA_SMOKE_SHOTS=1): every main view, light and dark, two window sizes. */
async function captureViews(win: BrowserWindow, outDir: string): Promise<void> {
  const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
  const sizes: [number, number][] = [
    [1600, 900],
    [1366, 768],
  ];
  for (const theme of ["light", "dark"] as const) {
    nativeTheme.themeSource = theme;
    for (const [w, h] of sizes) {
      win.setContentSize(w, h);
      for (const view of ["data", "model", "results", "narrative"]) {
        await win.webContents.executeJavaScript(`window.__semoraView(${JSON.stringify(view)})`, true);
        await pause(900);
        const shot = await win.webContents.capturePage();
        writeFileSync(path.join(outDir, `ui-${theme}-${w}-${view}.png`), shot.toPNG());
      }
    }
  }
}

async function runSmoke(win: BrowserWindow): Promise<void> {
  const outDir = process.env.SEMORA_SMOKE_OUT ?? app.getPath("temp");
  let report: Record<string, unknown>;
  try {
    const dataPath = JSON.stringify(process.env.SEMORA_SMOKE_DATA ?? "");
    const example = process.env.SEMORA_SMOKE_EXAMPLE ?? "";
    const examplePath = JSON.stringify(example && existsSync(example) ? example : "");
    const summary: unknown = await win.webContents.executeJavaScript(
      `window.__semoraSmoke(${dataPath}, ${examplePath})`,
      true,
    );
    await new Promise((resolve) => setTimeout(resolve, 500));
    const image = await win.webContents.capturePage();
    writeFileSync(path.join(outDir, "screenshot.png"), image.toPNG());
    if (process.env.SEMORA_SMOKE_SHOTS === "1") await captureViews(win, outDir);
    report = { ok: true, summary };
  } catch (error) {
    report = { ok: false, error: error instanceof Error ? error.message : String(error) };
  }
  writeFileSync(path.join(outDir, "report.json"), JSON.stringify(report, null, 1));
  app.quit();
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on("second-instance", (_event, argv) => {
    const project = projectFromArgv(argv);
    if (project) window?.webContents.send("app:open-project", project);
    if (window) {
      if (window.isMinimized()) window.restore();
      window.focus();
    }
  });

  void app.whenReady().then(() => {
    if (!devUrl) {
      Menu.setApplicationMenu(null);
      session.defaultSession.webRequest.onHeadersReceived((details, callback) => {
        callback({
          responseHeaders: {
            ...details.responseHeaders,
            "Content-Security-Policy": [
              "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:",
            ],
          },
        });
      });
    }
    sidecar.start();
    registerIpc();
    window = createWindow();
    window.on("closed", () => {
      window = null;
    });
    if (smoke) {
      const win = window;
      win.webContents.once("did-finish-load", () => void runSmoke(win));
    }
  });

  let stopping = false;
  app.on("before-quit", (event) => {
    if (stopping) return;
    stopping = true;
    event.preventDefault();
    void sidecar.stop().finally(() => app.quit());
  });

  app.on("window-all-closed", () => app.quit());
}
