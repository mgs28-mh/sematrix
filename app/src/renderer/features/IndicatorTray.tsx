// Left rail of the model view: the data file and the indicators that are still free.
import { type DragEvent, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { IconGrip, IconSearch, IconX } from "../components/Icons";
import { usedIndicators } from "../lib/model";
import { useStore } from "../store";
import { DRAG_TYPE } from "./Canvas";

export function IndicatorTray() {
  const { t } = useTranslation();
  const dataset = useStore((s) => s.dataset);
  const dataPath = useStore((s) => s.dataPath);
  const constructs = useStore((s) => s.constructs);
  const selectedConstruct = useStore((s) => s.selectedConstruct);
  const markers = useStore((s) => s.missingMarkers);
  const setMarkers = useStore((s) => s.setMissingMarkers);
  const importData = useStore((s) => s.importData);
  const addConstruct = useStore((s) => s.addConstruct);
  const addIndicators = useStore((s) => s.addIndicators);
  const [query, setQuery] = useState("");
  const [rawPicked, setPicked] = useState<string[]>([]);

  const free = useMemo(() => {
    const used = usedIndicators(constructs);
    return (dataset?.columns ?? []).filter((c) => c.type === "numeric" && !used.has(c.name));
  }, [dataset, constructs]);

  const freeNames = useMemo(() => new Set(free.map((column) => column.name)), [free]);
  const picked = useMemo(() => rawPicked.filter((name) => freeNames.has(name)), [rawPicked, freeNames]);

  const shown = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return needle ? free.filter((c) => c.name.toLowerCase().includes(needle)) : free;
  }, [free, query]);

  if (!dataset) {
    return (
      <aside className="rail left">
        <p className="rail-empty">{t("tray.no_data")}</p>
      </aside>
    );
  }

  function toggle(name: string) {
    setPicked((current) => (current.includes(name) ? current.filter((n) => n !== name) : [...current, name]));
  }

  function selectShown() {
    const next = new Set(picked);
    for (const column of shown) next.add(column.name);
    setPicked([...next]);
  }

  function onDragStart(event: DragEvent<HTMLLIElement>, name: string) {
    // Dragging a ticked indicator carries all ticked ones; otherwise just this one.
    const payload = picked.includes(name) ? picked : [name];
    event.dataTransfer.setData(DRAG_TYPE, JSON.stringify(payload));
    event.dataTransfer.effectAllowed = "copy";
  }

  async function makeConstruct() {
    const first = picked[0] ?? "";
    const prefix = /^(.*?)[\s_.-]*\d+$/.exec(first)?.[1]?.trim();
    await addConstruct((prefix || first).toUpperCase(), picked);
    setPicked([]);
  }

  const missingCells = dataset.columns.reduce((sum, column) => sum + column.missing, 0);

  return (
    <aside className="rail left">
      <section className="rail-block">
        <div className="rail-head">
          <h2>{t("data.heading")}</h2>
        </div>
        <dl className="stat-strip">
          <div>
            <dt>{t("data.rows_label")}</dt>
            <dd>{dataset.rows}</dd>
          </div>
          <div>
            <dt>{t("data.cols_label")}</dt>
            <dd>{dataset.columns.length}</dd>
          </div>
          <div>
            <dt>{t("data.missing_label")}</dt>
            <dd className={missingCells > 0 ? "warn" : ""}>{missingCells}</dd>
          </div>
        </dl>
        <label className="field">
          <span>{t("data.missing_markers")}</span>
          <span className="joined">
            <input value={markers} onChange={(e) => setMarkers(e.target.value)} />
            <button onClick={() => dataPath && void importData(dataPath)}>{t("data.reimport")}</button>
          </span>
        </label>
      </section>

      <section className="rail-block fill">
        <div className="rail-head">
          <h2>
            {t("tray.heading")} <span className="count">{free.length}</span>
          </h2>
          {shown.length > 0 && (
            <button className="bare link-btn" onClick={selectShown}>
              {t("tray.select_all")}
            </button>
          )}
        </div>
        <div className="search-box">
          <IconSearch className="search-icon" />
          <input
            type="search"
            placeholder={t("tray.search")}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          {query && (
            <button
              className="bare search-clear"
              aria-label={t("tray.clear_search")}
              onClick={() => setQuery("")}
            >
              <IconX />
            </button>
          )}
        </div>
        {free.length === 0 ? (
          <p className="quiet">{t("tray.empty")}</p>
        ) : shown.length === 0 ? (
          <p className="quiet">{t("tray.none_match")}</p>
        ) : (
          <ul className="tray" aria-label={t("tray.heading")}>
            {shown.map((column) => (
              <li
                key={column.name}
                draggable
                onDragStart={(event) => onDragStart(event, column.name)}
                onDoubleClick={() => {
                  if (selectedConstruct) void addIndicators(selectedConstruct, [column.name]);
                }}
                className={picked.includes(column.name) ? "picked" : ""}
              >
                <label>
                  <IconGrip className="tray-grip" />
                  <input
                    type="checkbox"
                    checked={picked.includes(column.name)}
                    onChange={() => toggle(column.name)}
                  />
                  <span>{column.name}</span>
                </label>
              </li>
            ))}
          </ul>
        )}
        <div className="tray-foot">
          {picked.length > 0 ? (
            <>
              <div className="tray-pick-info">
                <strong>{t("tray.selected", { count: picked.length })}</strong>
                <button className="bare link-btn" onClick={() => setPicked([])}>
                  {t("tray.clear_pick")}
                </button>
              </div>
              <button className="primary-soft" onClick={() => void makeConstruct()}>
                {t("tray.make")}
              </button>
            </>
          ) : (
            <span className="quiet">{t("tray.hint")}</span>
          )}
        </div>
      </section>
    </aside>
  );
}
