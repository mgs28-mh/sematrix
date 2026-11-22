// First screen: what to open. The one filled button here is the top bar's "Buka data"; this
// screen repeats it as a row, next to the recent projects and the example (audit U1).
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { readRecent } from "../lib/recent";
import { useStore } from "../store";

function fileName(path: string): string {
  return path.split(/[\\/]/).pop() ?? path;
}

function folder(path: string): string {
  return path.slice(0, Math.max(path.lastIndexOf("\\"), path.lastIndexOf("/")));
}

export function StartView() {
  const { t } = useTranslation();
  const ready = useStore((s) => s.engine === "ready");
  const starting = useStore((s) => s.engine === "starting");
  const openProject = useStore((s) => s.openProject);
  const openExample = useStore((s) => s.openExample);
  const importData = useStore((s) => s.importData);
  const setView = useStore((s) => s.setView);
  const [recent] = useState(readRecent);
  const [example, setExample] = useState<string | null>(null);

  useEffect(() => {
    void window.semora.examplePath().then(setExample);
  }, []);

  async function pickData() {
    const path = await window.semora.openDataFile();
    if (!path) return;
    await importData(path);
    if (useStore.getState().dataset) setView("data");
  }

  async function pickProject() {
    const path = await window.semora.openProjectFile();
    if (path) await openProject(path);
  }

  return (
    <div className="start">
      <section className="start-open">
        <h1>{t("start.title")}</h1>
        <p className="quiet">{starting ? t("start.engine_starting") : t("start.body")}</p>
        <button type="button" className="start-action" disabled={!ready} onClick={() => void pickData()}>
          <strong>{t("start.open_data")}</strong>
          <span>{t("start.open_data_hint")}</span>
        </button>
        <button type="button" className="start-action" disabled={!ready} onClick={() => void pickProject()}>
          <strong>{t("start.open_project")}</strong>
          <span>{t("start.open_project_hint")}</span>
        </button>
        {example && (
          <button
            type="button"
            className="start-action"
            disabled={!ready}
            onClick={() => void openExample(example)}
          >
            <strong>{t("start.open_example")}</strong>
            <span>{t("start.open_example_hint")}</span>
          </button>
        )}
      </section>
      <section className="start-recent">
        <h2>{t("start.recent")}</h2>
        {recent.length === 0 ? (
          <p className="quiet">{t("start.recent_none")}</p>
        ) : (
          <ul>
            {recent.map((path) => (
              <li key={path}>
                <button
                  type="button"
                  className="bare recent-item"
                  disabled={!ready}
                  onClick={() => void openProject(path)}
                >
                  <strong>{fileName(path)}</strong>
                  <span className="quiet">{folder(path)}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
