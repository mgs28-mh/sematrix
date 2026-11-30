// Collapsible quick-results dock below the model canvas.
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { useCurrentResults } from "../hooks";
import { KIND_NAME } from "../lib/kinds";
import { toDisplay } from "../lib/tables";
import { useStore } from "../store";
import { IconChevronDown } from "./Icons";
import { Splitter, usePersistedSize } from "./Splitter";

const OPEN_KEY = "sematrix-bottom-dock-open";
const PREFERRED_TABLES = [
  "path_coefficients",
  "cb_paths",
  "cb_fit_measures",
  "reliability",
  "r_squared",
  "htmt",
  "outer_loadings",
];

function readOpen(): boolean {
  try {
    return localStorage.getItem(OPEN_KEY) === "1";
  } catch {
    return false;
  }
}

export function BottomDock() {
  const { t } = useTranslation();
  const visible = useStore((s) => s.view === "model");
  const current = useCurrentResults();
  const selectResult = useStore((s) => s.selectResult);
  const setResultsPage = useStore((s) => s.setResultsPage);
  const setView = useStore((s) => s.setView);
  const [open, setOpen] = useState(readOpen);
  const [height, setHeight] = usePersistedSize("sematrix-bottom-dock-h", 200, 120, 420);
  const [pickedTable, setPickedTable] = useState<string | null>(null);

  const toggle = () => {
    setOpen((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(OPEN_KEY, next ? "1" : "0");
      } catch {
        // Ignore storage errors.
      }
      return next;
    });
  };

  // Prefer the newest SEM/PLS result (skipping pure descriptive runs unless that is all we have).
  const latest = useMemo(() => {
    for (let i = current.length - 1; i >= 0; i--) {
      if (current[i]?.kind !== "data.describe") return current[i] ?? null;
    }
    return current[current.length - 1] ?? null;
  }, [current]);

  const tableKeys = useMemo(() => {
    if (!latest) return [];
    const keys = Object.keys(latest.tables);
    const preferred = PREFERRED_TABLES.filter((k) => keys.includes(k));
    const rest = keys.filter((k) => !PREFERRED_TABLES.includes(k));
    return [...preferred, ...rest].slice(0, 8);
  }, [latest]);

  const activeTable = pickedTable && tableKeys.includes(pickedTable) ? pickedTable : (tableKeys[0] ?? null);
  const table = latest && activeTable ? latest.tables[activeTable] : undefined;
  const display = useMemo(
    () => (open && visible && latest && table ? toDisplay(table, latest.settings) : null),
    [open, visible, latest, table],
  );

  return (
    <section className="dock" aria-label={t("dock.title")}>
      {open && (
        <Splitter
          orientation="horizontal"
          side="bottom"
          size={height}
          min={120}
          max={420}
          setSize={setHeight}
          label={t("app.resize_bottom")}
        />
      )}
      <div className="dock-bar">
        <button type="button" className="bare dock-toggle" aria-expanded={open} onClick={toggle}>
          <IconChevronDown className={open ? "dock-chevron" : "dock-chevron closed"} />
          <span>{t("dock.title")}</span>
          {latest ? (
            <span className="dock-meta">{KIND_NAME[latest.kind]}</span>
          ) : (
            <span className="dock-meta">{t("dock.empty_short")}</span>
          )}
        </button>
        {open && latest && (
          <div className="dock-tabs" role="tablist" aria-label={t("results.tables")}>
            {tableKeys.map((key) => (
              <button
                key={key}
                type="button"
                role="tab"
                aria-selected={key === activeTable}
                className={key === activeTable ? "bare dock-tab active" : "bare dock-tab"}
                onClick={() => setPickedTable(key)}
              >
                {latest.tables[key]?.meta.title ?? key}
              </button>
            ))}
          </div>
        )}
        <span className="grow" />
        {latest && (
          <button
            type="button"
            className="bare link-btn dock-open"
            onClick={() => {
              selectResult(latest.result_id);
              setResultsPage("tables");
              setView("results");
            }}
          >
            {t("dock.open_results")}
          </button>
        )}
      </div>
      {open && visible && (
        <div className="dock-body" style={{ height }}>
          {!latest || !display ? (
            <p className="quiet dock-empty">{t("dock.empty")}</p>
          ) : (
            <table className="report dock-table">
              <thead>
                <tr>
                  <th scope="col" />
                  {display.headers.map((header, i) => (
                    <th scope="col" key={`${header}-${i}`}>
                      {header}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {display.rows.map((row, i) => (
                  <tr key={`${row.label}-${i}`}>
                    <th scope="row">{row.label}</th>
                    {row.cells.map((cell, j) => (
                      <td key={j}>{cell}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}
    </section>
  );
}
