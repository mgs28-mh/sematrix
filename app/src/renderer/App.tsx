import { createTheme, ThemeProvider } from "@mui/material/styles";
import {
  type KeyboardEvent as ReactKeyboardEvent,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useTranslation } from "react-i18next";
import type { MenuCommand, MenuLabel } from "../shared/rpc-types";
import { AppDialog } from "./components/AppDialog";
import {
  IconBrandMark,
  IconDatabase,
  IconDiagram,
  IconFileText,
  IconFolderOpen,
  IconSave,
  IconTable,
  IconX,
} from "./components/Icons";
import { AboutDialog } from "./features/AboutDialog";
import { Canvas } from "./features/Canvas";
import { DataView } from "./features/DataView";
import { DiagnosticsDialog } from "./features/DiagnosticsDialog";
import { IndicatorTray } from "./features/IndicatorTray";
import { Inspector } from "./features/Inspector";
import { NarrativeView } from "./features/NarrativeView";
import { RecoveryDialog } from "./features/RecoveryDialog";
import { ResultView } from "./features/ResultView";
import { RunMenu } from "./features/RunMenu";
import { formatDuration } from "./lib/format";
import { useStore } from "./store";

const KIND_NAME = {
  "pls.run": "PLS Algorithm",
  "pls.bootstrap": "Bootstrapping",
  "pls.predict": "PLSpredict",
  "pls.plsc": "PLSc Algorithm",
  "pls.plsc_bootstrap": "PLSc Bootstrapping",
  "pls.mga": "MGA & MICOM",
  "pls.redundancy": "Redundancy Analysis",
  "pls.cvpat": "CVPAT",
  "cb.run": "CB-SEM (lavaan)",
  "cb.invariance": "CB Invariance",
  "data.describe": "Descriptives",
} as const;

function baseName(filePath: string): string {
  const parts = filePath.split(/[\\/]/);
  return parts[parts.length - 1] || filePath;
}

async function pickAndImportData(): Promise<void> {
  const path = await window.semora.openDataFile();
  if (path) await useStore.getState().importData(path);
}

async function pickAndOpenProject(): Promise<void> {
  const path = await window.semora.openProjectFile();
  if (path) await useStore.getState().openProject(path);
}

const MENU_LABELS: MenuLabel[] = [
  "new_project",
  "undo",
  "redo",
  "diagram",
  "diagram_zoom_in",
  "diagram_zoom_out",
  "diagram_fit",
  "app_zoom",
  "open_project",
  "save_project",
  "save_project_as",
  "open_data",
  "quit",
  "theme",
  "theme_light",
  "theme_dark",
  "density",
  "density_normal",
  "density_compact",
  "language",
  "zoom_reset",
  "zoom_in",
  "zoom_out",
  "fullscreen",
  "diagnostics",
  "about",
];

const RAIL_LIMITS = { left: [180, 400], right: [220, 440] } as const;
const RAIL_STEP = 16;

function readPref(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writePref(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Preferences are a convenience; the app works without them.
  }
}

/**
 * The top bar holds only the work: the document, the four steps, and Hitung. Theme, density,
 * language, diagnostics and About live in the native View and Help menus.
 */
function TopBar() {
  const { t } = useTranslation();
  const dataset = useStore((s) => s.dataset);
  const dataPath = useStore((s) => s.dataPath);
  const projectPath = useStore((s) => s.projectPath);
  const ready = useStore((s) => s.engine === "ready");
  const view = useStore((s) => s.view);
  const setView = useStore((s) => s.setView);
  const resultCount = useStore((s) => s.results.length);
  const saveProject = useStore((s) => s.saveProject);

  return (
    <header className="topbar">
      <div className="brand">
        <IconBrandMark className="brand-mark" />
        <span className="wordmark">SEMora</span>
      </div>
      <div className="doc">
        <button
          className="btn-icon-only"
          title={t("project.open")}
          aria-label={t("project.open")}
          disabled={!ready}
          onClick={() => void pickAndOpenProject()}
        >
          <IconFolderOpen />
        </button>
        <button
          className="btn-icon-only"
          title={projectPath ? `${t("project.save")} (${baseName(projectPath)})` : t("project.save")}
          aria-label={t("project.save")}
          disabled={!ready}
          onClick={() => void saveProject(false)}
        >
          <IconSave />
        </button>
        {dataset && (
          <div className="doc-pill" title={dataPath ?? dataset.file}>
            <span className="doc-name">{baseName(dataset.file)}</span>
            <span className="doc-dims">
              {dataset.rows} × {dataset.columns.length}
            </span>
          </div>
        )}
        <button
          className={dataset ? "btn-icon" : "primary btn-icon"}
          onClick={() => void pickAndImportData()}
          disabled={!ready}
        >
          <IconDatabase />
          <span>{dataset ? t("data.change") : t("data.open")}</span>
        </button>
      </div>
      <div className="switch" role="tablist">
        <button role="tab" aria-selected={view === "data"} onClick={() => setView("data")}>
          <IconDatabase />
          <span>{t("view.data")}</span>
        </button>
        <button role="tab" aria-selected={view === "model"} onClick={() => setView("model")}>
          <IconDiagram />
          <span>{t("view.model")}</span>
        </button>
        <button role="tab" aria-selected={view === "results"} onClick={() => setView("results")}>
          <IconTable />
          <span>{t("view.results")}</span>
          {resultCount > 0 && <span className="count">{resultCount}</span>}
        </button>
        <button role="tab" aria-selected={view === "narrative"} onClick={() => setView("narrative")}>
          <IconFileText />
          <span>{t("view.narrative")}</span>
        </button>
      </div>
      <span className="grow" />
      {/* One filled button per screen: Buka data before any data, then Hitung on Data and Model, Ekspor DOCX on Bab IV. */}
      <RunMenu prominent={dataset !== null && (view === "data" || view === "model")} />
    </header>
  );
}

/** Keyboard-operable panel divider: arrows move it 16px, Shift+arrows 48px, Home/End to the limits. */
function Splitter({
  side,
  width,
  setWidth,
  onDragStart,
  label,
}: {
  side: "left" | "right";
  width: number;
  setWidth: (w: number) => void;
  onDragStart: () => void;
  label: string;
}) {
  const [min, max] = RAIL_LIMITS[side];
  function onKeyDown(event: ReactKeyboardEvent<HTMLDivElement>) {
    const step = event.shiftKey ? RAIL_STEP * 3 : RAIL_STEP;
    // The right rail grows to the left, so its arrows are mirrored.
    const grow = side === "left" ? "ArrowRight" : "ArrowLeft";
    const shrink = side === "left" ? "ArrowLeft" : "ArrowRight";
    let next: number | null = null;
    if (event.key === grow) next = width + step;
    else if (event.key === shrink) next = width - step;
    else if (event.key === "Home") next = min;
    else if (event.key === "End") next = max;
    if (next === null) return;
    event.preventDefault();
    setWidth(Math.max(min, Math.min(max, next)));
  }
  return (
    <div
      className="splitter"
      role="separator"
      tabIndex={0}
      aria-orientation="vertical"
      aria-label={label}
      aria-valuenow={width}
      aria-valuemin={min}
      aria-valuemax={max}
      onMouseDown={onDragStart}
      onKeyDown={onKeyDown}
    />
  );
}

function StatusBar() {
  const { t } = useTranslation();
  const engine = useStore((s) => s.engine);
  const hello = useStore((s) => s.hello);
  const job = useStore((s) => s.job);
  const cancel = useStore((s) => s.cancel);
  const validation = useStore((s) => s.validation);
  const constructs = useStore((s) => s.constructs.length);
  const paths = useStore((s) => s.paths.length);
  const projectPath = useStore((s) => s.projectPath);
  const issue = validation && !validation.valid ? validation.errors[0] : null;
  const percent = job?.fraction != null ? Math.round(job.fraction * 100) : null;

  return (
    <footer className="statusbar">
      <span className={issue ? "status-model problem" : "status-model"}>
        {constructs === 0
          ? ""
          : issue
            ? t(`errors.${issue.code}`, { defaultValue: issue.message })
            : `${t("inspector.constructs_count", { count: constructs })}, ${t("inspector.paths_count", { count: paths })}`}
      </span>
      {projectPath && (
        <span className="quiet" title={projectPath}>
          {baseName(projectPath)}
        </span>
      )}
      {job && (
        <span className="status-job" role="status">
          <span>
            {t("run.running", { kind: KIND_NAME[job.kind] })}
            {percent !== null && ` ${percent}%`}
            {job.etaSeconds != null && job.etaSeconds > 0
              ? `, ${t("run.eta", { time: formatDuration(job.etaSeconds) })}`
              : ""}
          </span>
          <span className={percent === null ? "meter waiting" : "meter"}>
            <span style={{ width: `${percent ?? 100}%` }} />
          </span>
          <button onClick={() => void cancel()}>{t("run.cancel")}</button>
        </span>
      )}
      <span className="grow" />
      <span className={`status-engine ${engine}`}>
        <span className="status-dot" aria-hidden="true" />
        <span>
          {engine === "starting" && t("app.engine_starting")}
          {engine === "failed" && t("app.engine_failed")}
          {engine === "ready" && hello && `R ${hello.r_version}, seminr ${hello.r_packages.seminr ?? "?"}`}
        </span>
      </span>
    </footer>
  );
}

export function App() {
  const { t, i18n } = useTranslation();
  const error = useStore((s) => s.error);
  const notice = useStore((s) => s.notice);
  const projectConflict = useStore((s) => s.projectConflict);
  const dismissConflict = useStore((s) => s.dismissConflict);
  const view = useStore((s) => s.view);
  const dismiss = useStore((s) => s.dismiss);
  const init = useStore((s) => s.init);
  const saveProject = useStore((s) => s.saveProject);
  const engineReady = useStore((s) => s.engine === "ready");
  const openProject = useStore((s) => s.openProject);
  const [dark, setDark] = useState<boolean>(() => {
    const saved = readPref("semora-theme");
    if (saved) return saved === "dark";
    return window.matchMedia?.("(prefers-color-scheme: dark)").matches ?? false;
  });
  const [compact, setCompact] = useState<boolean>(() => readPref("semora-density") === "compact");
  const [aboutOpen, setAboutOpen] = useState(false);
  const [diagnosticsOpen, setDiagnosticsOpen] = useState(false);
  const [confirmNew, setConfirmNew] = useState(false);
  const canUndo = useStore((s) => s.past.length > 0);
  const canRedo = useStore((s) => s.future.length > 0);
  const newProject = useStore((s) => s.newProject);

  /** File > Proyek baru: ask first when something is open, since unsaved work would be dropped. */
  const askNewProject = useCallback(() => {
    const s = useStore.getState();
    if (s.engine !== "ready" || s.job) return;
    if (s.dataset || s.constructs.length > 0 || s.results.length > 0) setConfirmNew(true);
    else s.newProject();
  }, []);
  const [leftWidth, setLeftWidth] = useState(244);
  const [rightWidth, setRightWidth] = useState(276);
  const draggingRef = useRef<"left" | "right" | null>(null);

  const startResize = useCallback((side: "left" | "right") => {
    draggingRef.current = side;
    document.body.style.cursor = "col-resize";
    document.body.style.userSelect = "none";
  }, []);

  useEffect(() => {
    const onMove = (e: MouseEvent) => {
      if (!draggingRef.current) return;
      if (draggingRef.current === "left") {
        setLeftWidth(Math.max(RAIL_LIMITS.left[0], Math.min(RAIL_LIMITS.left[1], e.clientX)));
      } else {
        setRightWidth(
          Math.max(RAIL_LIMITS.right[0], Math.min(RAIL_LIMITS.right[1], window.innerWidth - e.clientX)),
        );
      }
    };
    const onUp = () => {
      if (!draggingRef.current) return;
      draggingRef.current = null;
      document.body.style.cursor = "";
      document.body.style.userSelect = "";
    };
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
    return () => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
    };
  }, []);

  useEffect(() => {
    document.documentElement.setAttribute("data-theme", dark ? "dark" : "light");
    writePref("semora-theme", dark ? "dark" : "light");
  }, [dark]);

  useEffect(() => {
    document.documentElement.setAttribute("data-density", compact ? "compact" : "normal");
    writePref("semora-density", compact ? "compact" : "normal");
  }, [compact]);

  useEffect(() => {
    document.documentElement.lang = i18n.language;
  }, [i18n.language]);

  // Used by smoke screenshots (SEMORA_SMOKE_SHOTS=1) to show each view in both themes.
  useEffect(() => {
    window.__semoraTheme = (theme: "light" | "dark") => {
      document.documentElement.setAttribute("data-theme", theme);
      setDark(theme === "dark");
    };
    return () => {
      window.__semoraTheme = undefined;
    };
  }, []);

  // The native menu draws the current preferences in the current language.
  useEffect(() => {
    const labels = Object.fromEntries(MENU_LABELS.map((key) => [key, t(`menu.${key}`)])) as Record<
      MenuLabel,
      string
    >;
    window.semora.setMenuState({
      theme: dark ? "dark" : "light",
      density: compact ? "compact" : "normal",
      language: i18n.language === "en" ? "en" : "id",
      engineReady,
      canUndo,
      canRedo,
      modelView: view === "model",
      labels,
    });
  }, [dark, compact, i18n.language, engineReady, canUndo, canRedo, view, t]);

  useEffect(
    () =>
      window.semora.onMenuCommand((command: MenuCommand) => {
        const ready = useStore.getState().engine === "ready";
        switch (command) {
          case "new-project":
            askNewProject();
            break;
          case "undo":
            void useStore.getState().undo();
            break;
          case "redo":
            void useStore.getState().redo();
            break;
          case "diagram-zoom-in":
            useStore.getState().canvas("zoom-in");
            break;
          case "diagram-zoom-out":
            useStore.getState().canvas("zoom-out");
            break;
          case "diagram-fit":
            useStore.getState().canvas("fit");
            break;
          case "open-project":
            if (ready) void pickAndOpenProject();
            break;
          case "save-project":
            if (ready) void useStore.getState().saveProject(false);
            break;
          case "save-project-as":
            if (ready) void useStore.getState().saveProject(true);
            break;
          case "open-data":
            if (ready) void pickAndImportData();
            break;
          case "diagnostics":
            setDiagnosticsOpen(true);
            break;
          case "about":
            setAboutOpen(true);
            break;
          case "theme-light":
            setDark(false);
            break;
          case "theme-dark":
            setDark(true);
            break;
          case "density-normal":
            setCompact(false);
            break;
          case "density-compact":
            setCompact(true);
            break;
          case "lang-id":
            void i18n.changeLanguage("id");
            break;
          case "lang-en":
            void i18n.changeLanguage("en");
            break;
        }
      }),
    [i18n, askNewProject],
  );

  // MUI renders only the dialogs; their colors come from the CSS tokens (.app-dialog).
  const muiTheme = useMemo(
    () =>
      createTheme({
        palette: { mode: dark ? "dark" : "light" },
        typography: { fontFamily: "inherit" },
      }),
    [dark],
  );

  useEffect(() => {
    void init();
  }, [init]);

  // .semproj opened from Explorer (NSIS file association).
  useEffect(() => {
    if (!engineReady) return;
    void window.semora.takePendingProject().then((filePath) => {
      if (filePath) void openProject(filePath);
    });
    return window.semora.onOpenProject((filePath) => void openProject(filePath));
  }, [engineReady, openProject]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.ctrlKey && event.key.toLowerCase() === "s") {
        event.preventDefault();
        void saveProject(event.shiftKey);
      } else if (event.ctrlKey && !event.shiftKey && event.key.toLowerCase() === "n") {
        event.preventDefault();
        askNewProject();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [saveProject, askNewProject]);

  return (
    <ThemeProvider theme={muiTheme}>
      <div className="app">
        <TopBar />
        {(error || notice) && (
          <div className={error ? "alert problem" : "alert"} role="alert">
            <span>
              {error
                ? `${t(`errors.${error.code}`, { defaultValue: t("errors.unknown") })}${error.message ? ` ${error.message}` : ""}`
                : t(notice ?? "")}
            </span>
            <button className="bare" onClick={dismiss} aria-label={t("app.dismiss")}>
              <IconX />
            </button>
          </div>
        )}
        {/* The canvas stays mounted so zoom and pan survive a visit to other tabs. */}
        <main
          className={view === "model" ? "workbench" : "workbench hidden"}
          style={
            {
              "--left-rail-w": `${leftWidth}px`,
              "--right-rail-w": `${rightWidth}px`,
            } as React.CSSProperties
          }
        >
          <IndicatorTray />
          <Splitter
            side="left"
            width={leftWidth}
            setWidth={setLeftWidth}
            onDragStart={() => startResize("left")}
            label={t("app.resize_left")}
          />
          <Canvas />
          <Splitter
            side="right"
            width={rightWidth}
            setWidth={setRightWidth}
            onDragStart={() => startResize("right")}
            label={t("app.resize_right")}
          />
          <Inspector />
        </main>
        {view === "data" && (
          <main className="workbench">
            <DataView />
          </main>
        )}
        {view === "results" && (
          <main className="workbench">
            <ResultView />
          </main>
        )}
        {view === "narrative" && (
          <main className="workbench">
            <NarrativeView />
          </main>
        )}
        <StatusBar />
        <RecoveryDialog />
        <AboutDialog open={aboutOpen} onClose={() => setAboutOpen(false)} />
        <DiagnosticsDialog open={diagnosticsOpen} onClose={() => setDiagnosticsOpen(false)} />
        <AppDialog
          open={confirmNew}
          onClose={() => setConfirmNew(false)}
          title={t("project.new_title")}
          actions={
            <>
              <button type="button" className="btn-secondary" onClick={() => setConfirmNew(false)}>
                {t("project.cancel")}
              </button>
              <button
                type="button"
                className="btn-secondary"
                onClick={() => {
                  setConfirmNew(false);
                  void saveProject(false).then(() => {
                    // Only start over when the save went through (not cancelled, no conflict).
                    const s = useStore.getState();
                    if (s.projectPath && !s.projectConflict && !s.error) newProject();
                  });
                }}
              >
                {t("project.new_save_first")}
              </button>
              <button
                type="button"
                className="btn-primary"
                onClick={() => {
                  setConfirmNew(false);
                  newProject();
                }}
              >
                {t("project.new_discard")}
              </button>
            </>
          }
        >
          <p>{t("project.new_body")}</p>
        </AppDialog>
        <AppDialog
          open={Boolean(projectConflict)}
          onClose={dismissConflict}
          title={t("project.conflict_title")}
          actions={
            <>
              <button type="button" className="btn-secondary" onClick={dismissConflict}>
                {t("project.cancel")}
              </button>
              <button
                type="button"
                className="btn-secondary"
                onClick={() => {
                  dismissConflict();
                  void saveProject(true, false);
                }}
              >
                {t("project.save_copy")}
              </button>
              <button type="button" className="btn-primary" onClick={() => void saveProject(false, true)}>
                {t("project.overwrite")}
              </button>
            </>
          }
        >
          <p>{t("project.conflict_body", { path: projectConflict ? baseName(projectConflict.path) : "" })}</p>
        </AppDialog>
      </div>
    </ThemeProvider>
  );
}
