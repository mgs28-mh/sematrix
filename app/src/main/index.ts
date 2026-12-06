// Electron main process: window, IPC bridge to the sidecar, file dialog.
import { existsSync, writeFileSync } from "node:fs";
import path from "node:path";
import { BrowserWindow, Menu, app, dialog, ipcMain, nativeTheme, screen, session, shell } from "electron";
import { engineLaunch } from "./engine";
import { RotatingLog } from "./log";
import { CloseGuard } from "./closeGuard";
import { LEGACY_NAME, PROJECT_EXT, PROJECT_EXTENSIONS, isProjectFile, migrateLegacyData } from "./legacyData";
import { installedLogDir, isMac, isWindows } from "./platform";
import { Sidecar } from "./sidecar";
import { MIN_HEIGHT, MIN_WIDTH, readWindowState, writeWindowState } from "./windowState";
import type { ContextMenuItem, DocumentState, MenuCommand, MenuState } from "../shared/rpc-types";

const devUrl = process.env.SEMATRIX_DEV_URL;
const smoke = process.env.SEMATRIX_SMOKE === "1";
const repoRoot = path.resolve(app.getAppPath(), "..");
const devCache = path.join(repoRoot, ".cache");

// In development keep Chromium's profile and the engine's job files inside the repo (.cache is
// git-ignored), so nothing accumulates on drive C. The installed app uses the OS folders: on
// Windows %APPDATA%\SEMatrix and %LOCALAPPDATA%\SEMatrix\tmp (docs/13), on macOS
// ~/Library/Application Support/SEMatrix and ~/Library/Caches/SEMatrix (ADR-061).
if (!app.isPackaged) {
  // The smoke test switches theme and writes storage: it gets its own profile.
  app.setPath("userData", path.join(devCache, smoke ? "userdata-smoke" : "userdata"));
}
// ADR-027: the OS log folder when installed (platform.ts), <repo>\.cache\logs in development.
const logDir = app.isPackaged
  ? installedLogDir(app.getPath("appData"), app.getPath("home"), process.platform)
  : path.join(devCache, "logs");
const mainLog = new RotatingLog(logDir);
if (app.isPackaged && isWindows(process.platform)) {
  // ADR-060: before the engine starts, because it reads the team profile. SEMora was Windows only.
  const localAppData = process.env.LOCALAPPDATA ?? path.join(app.getPath("home"), "AppData", "Local");
  for (const copied of migrateLegacyData(app.getPath("appData"), localAppData)) {
    mainLog.write("info", `copied from ${LEGACY_NAME}: ${copied}`);
  }
}
const sidecar = new Sidecar(
  engineLaunch({ packaged: app.isPackaged, smoke, repoRoot, resourcesPath: process.resourcesPath, logDir }),
  (level, message) => mainLog.write(level, message),
);
mainLog.write("info", `SEMatrix ${app.getVersion()} starting (packaged: ${app.isPackaged})`);
process.on("uncaughtException", (error) =>
  mainLog.write("error", `uncaught: ${error.stack ?? error.message}`),
);
let window: BrowserWindow | null = null;
const closeGuard = new CloseGuard();

/**
 * A project file given on the command line (double-click via the NSIS file association).
 * macOS delivers a double-click in Finder through the open-file event instead.
 */
function projectFromArgv(argv: string[]): string | null {
  const hit = argv.slice(1).find((arg) => isProjectFile(arg) && existsSync(arg));
  return hit ? path.resolve(hit) : null;
}
let pendingProject = app.isPackaged ? projectFromArgv(process.argv) : null;

function createWindow(): BrowserWindow {
  const isDark = nativeTheme.shouldUseDarkColors;
  const statePath = path.join(app.getPath("userData"), "window-state.json");
  const saved = smoke
    ? { width: 1360, height: 860 }
    : readWindowState(
        statePath,
        screen.getAllDisplays().map((d) => d.workArea),
      );
  const win = new BrowserWindow({
    x: saved.x,
    y: saved.y,
    width: saved.width,
    height: saved.height,
    minWidth: MIN_WIDTH,
    minHeight: MIN_HEIGHT,
    title: "SEMatrix",
    backgroundColor: isDark ? BENCH.dark : BENCH.light,
    webPreferences: {
      preload: path.join(__dirname, "..", "preload", "index.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  if (!smoke && saved.maximized) win.maximize();
  if (!smoke) {
    let saveTimer: ReturnType<typeof setTimeout> | null = null;
    const persist = () => {
      if (win.isDestroyed()) return;
      const bounds = win.getNormalBounds();
      writeWindowState(statePath, {
        x: bounds.x,
        y: bounds.y,
        width: bounds.width,
        height: bounds.height,
        maximized: win.isMaximized(),
      });
    };
    const schedulePersist = () => {
      if (saveTimer) clearTimeout(saveTimer);
      saveTimer = setTimeout(persist, 250);
    };
    win.on("resize", schedulePersist);
    win.on("move", schedulePersist);
    win.on("maximize", persist);
    win.on("unmaximize", persist);
    win.on("close", () => {
      if (saveTimer) clearTimeout(saveTimer);
      persist();
    });
  }
  // The renderer never navigates away and never opens other windows.
  win.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  if (!devUrl) win.webContents.on("will-navigate", (event) => event.preventDefault());
  if (devUrl) {
    void win.loadURL(devUrl);
  } else {
    void win.loadFile(path.join(app.getAppPath(), "dist", "index.html"), smoke ? { search: "smoke=1" } : {});
  }
  return win;
}

/** Window background before the page paints: the same values as --desk in styles.css. */
const BENCH = { light: "#eceef1", dark: "#13161b" } as const;

function isMenuState(value: unknown): value is MenuState {
  if (!value || typeof value !== "object") return false;
  const v = value as Partial<MenuState>;
  return (
    (v.theme === "light" || v.theme === "dark") &&
    (v.density === "normal" || v.density === "compact") &&
    (v.language === "id" || v.language === "en") &&
    typeof v.engineReady === "boolean" &&
    typeof v.canUndo === "boolean" &&
    typeof v.canRedo === "boolean" &&
    typeof v.modelView === "boolean" &&
    !!v.labels &&
    Object.keys(DEFAULT_MENU_STATE.labels).every(
      (key) => typeof (v.labels as Record<string, unknown>)[key] === "string",
    )
  );
}

function registerIpc(): void {
  ipcMain.on("menu:state", (_event, state: unknown) => {
    if (!isMenuState(state)) return;
    // The title bar and the window background follow the app's theme, not only the OS one.
    nativeTheme.themeSource = state.theme;
    window?.setBackgroundColor(BENCH[state.theme]);
    Menu.setApplicationMenu(buildAppMenu(state));
  });

  ipcMain.on("document:state", (_event, state: DocumentState) => {
    closeGuard.update(state);
    if (!window) return;
    const name = typeof state.name === "string" ? state.name : "";
    window.setTitle([state.dirty ? "*" : "", name, name ? " - " : "", "SEMatrix"].join(""));
  });
  ipcMain.on("app:confirm-close", () => {
    closeGuard.allow();
    window?.close();
  });
  ipcMain.handle("engine:restart", async () => {
    await sidecar.stop();
    sidecar.start();
  });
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
      filters: [{ name: "Data (CSV, Excel, SPSS)", extensions: ["csv", "txt", "xlsx", "sav"] }],
    });
    return picked.canceled ? null : (picked.filePaths[0] ?? null);
  });
  ipcMain.handle("dialog:open-project", async () => {
    if (!window) return null;
    const picked = await dialog.showOpenDialog(window, {
      properties: ["openFile"],
      filters: [{ name: "SEMatrix Project", extensions: [...PROJECT_EXTENSIONS] }],
    });
    return picked.canceled ? null : (picked.filePaths[0] ?? null);
  });
  /** Save dialog; in smoke mode the file goes straight to the smoke output folder. */
  async function pickSavePath(
    defaultName: string,
    filters: { name: string; extensions: string[] }[],
  ): Promise<string | null> {
    if (smoke) return path.join(process.env.SEMATRIX_SMOKE_OUT ?? app.getPath("temp"), defaultName);
    if (!window) return null;
    const picked = await dialog.showSaveDialog(window, { defaultPath: defaultName, filters });
    return picked.canceled ? null : (picked.filePath ?? null);
  }
  const profileFilter = [{ name: "SEMatrix Team Profile", extensions: ["zip"] }];
  ipcMain.handle("dialog:open-profile", async () => {
    if (!window) return null;
    const picked = await dialog.showOpenDialog(window, { properties: ["openFile"], filters: profileFilter });
    return picked.canceled ? null : (picked.filePaths[0] ?? null);
  });
  ipcMain.handle("dialog:save-profile", () => pickSavePath("team-profile.zip", profileFilter));
  ipcMain.handle("dialog:pick-folder", async () => {
    if (!window) return null;
    const picked = await dialog.showOpenDialog(window, { properties: ["openDirectory"] });
    return picked.canceled ? null : (picked.filePaths[0] ?? null);
  });
  // The path to start never comes from the renderer: the engine hands over a copy it has hashed.
  ipcMain.handle("update:install", async () => {
    const reply = await sidecar.call("app.prepare_update");
    if (!reply.ok) return { code: reply.error.dataCode ?? "unknown", message: "" };
    const file = (reply.result as { path: string }).path;
    const failure = await shell.openPath(file);
    if (!failure) return null;
    mainLog.write("error", `update: ${failure}`);
    return { code: "UPDATE_START_FAILED", message: failure };
  });
  ipcMain.handle("dialog:save-project", (_event, defaultName?: string) =>
    pickSavePath(defaultName || `project.${PROJECT_EXT}`, [
      { name: "SEMatrix Project", extensions: [PROJECT_EXT] },
    ]),
  );
  ipcMain.handle("dialog:save-docx", (_event, defaultName?: string) =>
    pickSavePath(defaultName || "bab4-sematrix.docx", [{ name: "Word Document", extensions: ["docx"] }]),
  );
  ipcMain.handle("app:example-path", () => {
    const file = path.join(
      app.isPackaged ? process.resourcesPath : repoRoot,
      "examples",
      "corporate-reputation.smtr",
    );
    return existsSync(file) ? file : null;
  });
  // Chapter IV as PDF: print what is on screen; the print rules keep only the manuscript.
  ipcMain.handle("dialog:save-pdf", async (_event, defaultName: string) => {
    if (!window) return null;
    const target = await pickSavePath(defaultName, [{ name: "PDF", extensions: ["pdf"] }]);
    if (!target) return null;
    try {
      const pdf = await window.webContents.printToPDF({
        pageSize: "A4",
        preferCSSPageSize: true,
        printBackground: false,
      });
      writeFileSync(target, pdf);
      return target;
    } catch (error) {
      mainLog.write("error", `pdf export: ${error instanceof Error ? error.message : String(error)}`);
      return "failed";
    }
  });
  ipcMain.handle("dialog:save-diagnostics", async () => {
    if (!window) return null;
    const stamp = new Date().toISOString().slice(0, 10);
    const picked = await dialog.showSaveDialog(window, {
      defaultPath: `sematrix-diagnostik-${stamp}.zip`,
      filters: [{ name: "ZIP", extensions: ["zip"] }],
    });
    return picked.canceled ? null : (picked.filePath ?? null);
  });
  ipcMain.handle("dialog:save-xlsx", (_event, defaultName?: string) =>
    pickSavePath(defaultName || "hasil-sematrix.xlsx", [{ name: "Excel Workbook", extensions: ["xlsx"] }]),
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
  ipcMain.handle("context-menu:show", (_event, rawItems: unknown) => {
    if (!window || window.isDestroyed() || !Array.isArray(rawItems)) return Promise.resolve(null);
    return new Promise<string | null>((resolve) => {
      let settled = false;
      const finish = (id: string | null) => {
        if (settled) return;
        settled = true;
        resolve(id);
      };
      const template: Electron.MenuItemConstructorOptions[] = [];
      for (const entry of rawItems) {
        if (!entry || typeof entry !== "object") continue;
        const item = entry as Partial<Extract<ContextMenuItem, { id: string }>>;
        if ((entry as { type?: unknown }).type === "separator") {
          template.push({ type: "separator" });
          continue;
        }
        if (typeof item.id !== "string" || typeof item.label !== "string") continue;
        const id = item.id;
        template.push({
          type: item.type === "checkbox" || item.type === "radio" ? item.type : "normal",
          label: item.label,
          enabled: item.enabled !== false,
          checked: item.checked === true,
          click: () => finish(id),
        });
      }
      if (template.length === 0) {
        finish(null);
        return;
      }
      const menu = Menu.buildFromTemplate(template);
      menu.popup({ window: window ?? undefined, callback: () => finish(null) });
    });
  });

  sidecar.onUnexpectedExit(() => {
    if (window && !window.isDestroyed()) window.webContents.send("engine:exit");
  });
  sidecar.onNotification((notification) => {
    window?.webContents.send("rpc:notification", notification);
  });
}

/** UI review screenshots (SEMATRIX_SMOKE_SHOTS=1): every main view, light and dark, two window sizes. */
async function captureViews(win: BrowserWindow, outDir: string): Promise<void> {
  const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
  const sizes: [number, number][] = [
    [1600, 900],
    [1366, 768],
    [1000, 700],
  ];
  for (const theme of ["light", "dark"] as const) {
    // The app keeps its own theme (View > Theme, saved in localStorage), so switch that one; the
    // OS theme alone would leave a saved choice on screen.
    await win.webContents.executeJavaScript(`window.__sematrixTheme(${JSON.stringify(theme)})`, true);
    const applied: unknown = await win.webContents.executeJavaScript(
      "document.documentElement.dataset.theme",
      true,
    );
    if (applied !== theme)
      throw new Error(`screenshots: theme ${theme} not applied (got ${String(applied)})`);
    for (const [w, h] of sizes) {
      win.setContentSize(w, h);
      for (const view of ["data", "model", "results", "narrative"]) {
        await win.webContents.executeJavaScript(`window.__sematrixView(${JSON.stringify(view)})`, true);
        await pause(900);
        const shot = await win.webContents.capturePage();
        writeFileSync(path.join(outDir, `ui-${theme}-${w}-${view}.png`), shot.toPNG());
      }
    }
  }
}

async function runSmoke(win: BrowserWindow): Promise<void> {
  const outDir = process.env.SEMATRIX_SMOKE_OUT ?? app.getPath("temp");
  let report: Record<string, unknown>;
  try {
    const dataPath = JSON.stringify(process.env.SEMATRIX_SMOKE_DATA ?? "");
    const example = process.env.SEMATRIX_SMOKE_EXAMPLE ?? "";
    const examplePath = JSON.stringify(example && existsSync(example) ? example : "");
    const summary: unknown = await win.webContents.executeJavaScript(
      `window.__sematrixSmoke(${dataPath}, ${examplePath})`,
      true,
    );
    await new Promise((resolve) => setTimeout(resolve, 500));
    const image = await win.webContents.capturePage();
    writeFileSync(path.join(outDir, "screenshot.png"), image.toPNG());
    if (process.env.SEMATRIX_SMOKE_SHOTS === "1") await captureViews(win, outDir);
    report = { ok: true, summary };
  } catch (error) {
    report = { ok: false, error: error instanceof Error ? error.message : String(error) };
  }
  writeFileSync(path.join(outDir, "report.json"), JSON.stringify(report, null, 1));
  app.quit();
}

/** Until the renderer reports its preferences and translations (menu:state). */
const DEFAULT_MENU_STATE: MenuState = {
  theme: nativeTheme.shouldUseDarkColors ? "dark" : "light",
  density: "normal",
  language: "en",
  engineReady: false,
  canUndo: false,
  canRedo: false,
  modelView: false,
  labels: {
    new_project: "New project",
    undo: "Undo model change",
    redo: "Redo model change",
    diagram: "Diagram",
    diagram_zoom_in: "Zoom in",
    diagram_zoom_out: "Zoom out",
    diagram_fit: "Fit to window",
    app_zoom: "Interface size",
    open_project: "Open project…",
    save_project: "Save project",
    save_project_as: "Save project as…",
    open_data: "Open data…",
    quit: "Quit",
    theme: "Theme",
    theme_light: "Light",
    theme_dark: "Dark",
    density: "Density",
    density_normal: "Normal",
    density_compact: "Compact",
    language: "Interface language",
    zoom_reset: "Actual size",
    zoom_in: "Zoom in",
    zoom_out: "Zoom out",
    fullscreen: "Full screen",
    sample_size: "Sample size calculator…",
    team_profile: "Team profile…",
    glossary: "Glossary…",
    tour: "Take the tour",
    diagnostics: "Diagnostic package…",
    about: "About SEMatrix",
  },
};

/** View > Interface size: step the whole page zoom; 0 resets it. */
function zoomInterface(step: number): void {
  const contents = window?.webContents;
  if (!contents) return;
  const level = step === 0 ? 0 : Math.max(-3, Math.min(3, contents.getZoomLevel() + step));
  contents.setZoomLevel(level);
}

/**
 * Native menu bar (File, Edit, View, Help: the names the project owner asked for). Every item
 * either uses an Electron role or sends a command to the renderer, which owns the state.
 */
function buildAppMenu(state: MenuState): Menu {
  const l = state.labels;
  const send = (command: MenuCommand) => () => window?.webContents.send("menu:command", command);
  const viewSubmenu: Electron.MenuItemConstructorOptions[] = [
    {
      label: l.theme,
      submenu: [
        { label: l.theme_light, type: "radio", checked: state.theme === "light", click: send("theme-light") },
        { label: l.theme_dark, type: "radio", checked: state.theme === "dark", click: send("theme-dark") },
      ],
    },
    {
      label: l.density,
      submenu: [
        {
          label: l.density_normal,
          type: "radio",
          checked: state.density === "normal",
          click: send("density-normal"),
        },
        {
          label: l.density_compact,
          type: "radio",
          checked: state.density === "compact",
          click: send("density-compact"),
        },
      ],
    },
    {
      label: l.language,
      submenu: [
        { label: "Indonesia", type: "radio", checked: state.language === "id", click: send("lang-id") },
        { label: "English", type: "radio", checked: state.language === "en", click: send("lang-en") },
      ],
    },
    { type: "separator" },
    // Ctrl+plus/minus/0 zoom the diagram (handled by the renderer on the Model screen), so the
    // whole-interface zoom has no shortcut of its own.
    {
      label: l.diagram,
      submenu: [
        {
          label: l.diagram_zoom_in,
          enabled: state.modelView,
          accelerator: "CmdOrCtrl+=",
          registerAccelerator: false,
          click: send("diagram-zoom-in"),
        },
        {
          label: l.diagram_zoom_out,
          enabled: state.modelView,
          accelerator: "CmdOrCtrl+-",
          registerAccelerator: false,
          click: send("diagram-zoom-out"),
        },
        {
          label: l.diagram_fit,
          enabled: state.modelView,
          accelerator: "CmdOrCtrl+0",
          registerAccelerator: false,
          click: send("diagram-fit"),
        },
      ],
    },
    {
      label: l.app_zoom,
      submenu: [
        { label: l.zoom_in, click: () => zoomInterface(0.5) },
        { label: l.zoom_out, click: () => zoomInterface(-0.5) },
        { label: l.zoom_reset, click: () => zoomInterface(0) },
      ],
    },
    { type: "separator" },
    { role: "togglefullscreen", label: l.fullscreen },
  ];
  if (devUrl) {
    viewSubmenu.push({ type: "separator" }, { role: "reload" }, { role: "toggleDevTools" });
  }
  const ready = state.engineReady;
  const mac = isMac(process.platform);
  // macOS: the first menu is the app menu, which holds About and Quit (ADR-061).
  const appMenu: Electron.MenuItemConstructorOptions[] = mac
    ? [
        {
          label: app.name,
          submenu: [
            { label: l.about, click: send("about") },
            { type: "separator" },
            { role: "services" },
            { type: "separator" },
            { role: "hide" },
            { role: "hideOthers" },
            { role: "unhide" },
            { type: "separator" },
            { role: "quit", label: l.quit },
          ],
        },
      ]
    : [];
  const quitItems: Electron.MenuItemConstructorOptions[] = mac
    ? []
    : [{ type: "separator" }, { role: "quit", label: l.quit }];
  const aboutItems: Electron.MenuItemConstructorOptions[] = mac
    ? []
    : [{ type: "separator" }, { label: l.about, click: send("about") }];
  return Menu.buildFromTemplate([
    ...appMenu,
    {
      label: "File",
      submenu: [
        {
          label: l.new_project,
          enabled: ready,
          accelerator: "CmdOrCtrl+N",
          registerAccelerator: false,
          click: send("new-project"),
        },
        {
          label: l.open_project,
          enabled: ready,
          accelerator: "CmdOrCtrl+O",
          registerAccelerator: false,
          click: send("open-project"),
        },
        // The renderer handles Ctrl+S itself (it also works when the menu bar is hidden), so the
        // menu only shows the shortcut.
        {
          label: l.save_project,
          enabled: ready,
          accelerator: "CmdOrCtrl+S",
          registerAccelerator: false,
          click: send("save-project"),
        },
        {
          label: l.save_project_as,
          enabled: ready,
          accelerator: "CmdOrCtrl+Shift+S",
          registerAccelerator: false,
          click: send("save-project-as"),
        },
        { type: "separator" },
        { label: l.open_data, enabled: ready, click: send("open-data") },
        { label: l.team_profile, enabled: ready, click: send("team-profile") },
        ...quitItems,
      ],
    },
    {
      label: "Edit",
      submenu: [
        // Undo/redo act on the model (the canvas history). Text fields keep their own Ctrl+Z,
        // which is why these shortcuts are shown but not registered.
        {
          label: l.undo,
          enabled: state.canUndo,
          accelerator: "CmdOrCtrl+Z",
          registerAccelerator: false,
          click: send("undo"),
        },
        {
          label: l.redo,
          enabled: state.canRedo,
          accelerator: "CmdOrCtrl+Y",
          registerAccelerator: false,
          click: send("redo"),
        },
        { type: "separator" },
        { role: "cut" },
        { role: "copy" },
        { role: "paste" },
        { role: "selectAll" },
      ],
    },
    { label: "View", submenu: viewSubmenu },
    {
      label: "Help",
      submenu: [
        { label: l.tour, click: send("tour") },
        { label: l.glossary, click: send("glossary") },
        { type: "separator" },
        { label: l.sample_size, enabled: ready, click: send("sample-size") },
        { label: l.diagnostics, enabled: ready, click: send("diagnostics") },
        ...aboutItems,
      ],
    },
  ]);
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  // macOS: a double-click in Finder (or a drop on the Dock icon) arrives here, also before the
  // app is ready. Until the renderer has taken the pending project, keep it there.
  app.on("open-file", (event, file) => {
    event.preventDefault();
    if (!isProjectFile(file) || !existsSync(file)) return;
    if (window && !window.webContents.isLoading()) {
      window.webContents.send("app:open-project", file);
      if (window.isMinimized()) window.restore();
      window.focus();
    } else {
      pendingProject = file;
    }
  });

  app.on("second-instance", (_event, argv) => {
    const project = projectFromArgv(argv);
    if (project) window?.webContents.send("app:open-project", project);
    if (window) {
      if (window.isMinimized()) window.restore();
      window.focus();
    }
  });

  void app.whenReady().then(() => {
    Menu.setApplicationMenu(buildAppMenu(DEFAULT_MENU_STATE));
    if (!devUrl) {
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
    window.on("page-title-updated", (event) => event.preventDefault());
    window.on("close", (event) => {
      if (smoke || !closeGuard.mustAsk()) return;
      event.preventDefault();
      window?.webContents.send("app:close-request");
    });
    // A dead renderer cannot answer; the snapshot is offered at the next start.
    window.webContents.on("render-process-gone", () => closeGuard.allow());
    window.on("unresponsive", () => closeGuard.allow());
    window.on("responsive", () => closeGuard.revoke());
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
    // File > Quit arrives here before the window is asked to close.
    if (!smoke && window && closeGuard.mustAsk()) {
      event.preventDefault();
      window.close();
      return;
    }
    stopping = true;
    event.preventDefault();
    void sidecar.stop().finally(() => app.quit());
  });

  // Also on macOS: SEMatrix is a single-window app, and an engine (with R) kept running behind a
  // closed window would hold CPU and job files (ADR-061).
  app.on("window-all-closed", () => app.quit());
}
