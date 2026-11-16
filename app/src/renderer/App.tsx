import { useEffect } from "react";
import { useTranslation } from "react-i18next";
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
import { AboutButton } from "./features/AboutDialog";
import { Canvas } from "./features/Canvas";
import { DataView } from "./features/DataView";
import { DiagnosticsButton } from "./features/DiagnosticsDialog";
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

function TopBar() {
  const { t, i18n } = useTranslation();
  const dataset = useStore((s) => s.dataset);
  const dataPath = useStore((s) => s.dataPath);
  const projectPath = useStore((s) => s.projectPath);
  const ready = useStore((s) => s.engine === "ready");
  const view = useStore((s) => s.view);
  const setView = useStore((s) => s.setView);
  const resultCount = useStore((s) => s.results.length);
  const importData = useStore((s) => s.importData);
  const saveProject = useStore((s) => s.saveProject);
  const openProject = useStore((s) => s.openProject);

  async function openData() {
    const path = await window.semora.openDataFile();
    if (path) await importData(path);
  }

  async function openProj() {
    const path = await window.semora.openProjectFile();
    if (path) await openProject(path);
  }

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
          onClick={() => void openProj()}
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
          onClick={() => void openData()}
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
      <RunMenu />
      <div className="segmented lang-switch" role="group" aria-label="Language">
        <button
          className={i18n.language === "id" ? "on" : ""}
          aria-pressed={i18n.language === "id"}
          onClick={() => void i18n.changeLanguage("id")}
        >
          ID
        </button>
        <button
          className={i18n.language === "en" ? "on" : ""}
          aria-pressed={i18n.language === "en"}
          onClick={() => void i18n.changeLanguage("en")}
        >
          EN
        </button>
      </div>
      <DiagnosticsButton />
      <AboutButton />
    </header>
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
            : `${t("inspector.constructs_count", { count: constructs })} · ${t("inspector.paths_count", { count: paths })}`}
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
          {engine === "ready" && hello && `R ${hello.r_version} · seminr ${hello.r_packages.seminr ?? "?"}`}
        </span>
      </span>
    </footer>
  );
}

export function App() {
  const { t } = useTranslation();
  const error = useStore((s) => s.error);
  const notice = useStore((s) => s.notice);
  const projectConflict = useStore((s) => s.projectConflict);
  const dismissConflict = useStore((s) => s.dismissConflict);
  const view = useStore((s) => s.view);
  const dismiss = useStore((s) => s.dismiss);
  const init = useStore((s) => s.init);
  const saveProject = useStore((s) => s.saveProject);

  useEffect(() => {
    void init();
  }, [init]);

  // .semproj opened from Explorer (NSIS file association).
  const engineReady = useStore((s) => s.engine === "ready");
  const openProject = useStore((s) => s.openProject);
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
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [saveProject]);

  return (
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
      <main className={view === "model" ? "workbench" : "workbench hidden"}>
        <IndicatorTray />
        <Canvas />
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
      {projectConflict && (
        <div className="modal-backdrop" role="dialog" aria-modal="true">
          <div className="modal-card">
            <h3>{t("project.conflict_title")}</h3>
            <p>{t("project.conflict_body", { path: baseName(projectConflict.path) })}</p>
            <div className="modal-actions">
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
              <button type="button" className="btn-secondary" onClick={dismissConflict}>
                {t("project.cancel")}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
