// Left rail of the model view: the data file and the indicators that are still free.
import { type DragEvent, type MouseEvent as ReactMouseEvent, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { IconGrip, IconSearch, IconX } from "../components/Icons";
import { isIndicator } from "../lib/columns";
import { usedIndicators } from "../lib/model";
import { useStore } from "../store";
import { DRAG_TYPE } from "./Canvas";

export function IndicatorTray() {
  const { t } = useTranslation();
  const dataset = useStore((s) => s.dataset);
  const constructs = useStore((s) => s.constructs);
  const selectedConstruct = useStore((s) => s.selectedConstruct);
  const addConstruct = useStore((s) => s.addConstruct);
  const addIndicators = useStore((s) => s.addIndicators);
  const selectConstruct = useStore((s) => s.selectConstruct);
  const [query, setQuery] = useState("");
  // "free": what can still be dragged onto the canvas; "all": also the used ones, with their construct.
  const [filter, setFilter] = useState<"free" | "all">("free");
  const [rawPicked, setPicked] = useState<string[]>([]);

  const roles = useStore((s) => s.columnRoles);
  const free = useMemo(() => {
    const used = usedIndicators(constructs);
    return (dataset?.columns ?? []).filter((c) => isIndicator(c, roles) && !used.has(c.name));
  }, [dataset, constructs, roles]);

  const owner = useMemo(() => {
    const map = new Map<string, string>();
    for (const construct of constructs) for (const name of construct.indicators) map.set(name, construct.id);
    return map;
  }, [constructs]);

  const numeric = useMemo(() => (dataset?.columns ?? []).filter((c) => c.type === "numeric"), [dataset]);

  const freeNames = useMemo(() => new Set(free.map((column) => column.name)), [free]);
  const picked = useMemo(() => rawPicked.filter((name) => freeNames.has(name)), [rawPicked, freeNames]);

  const listed = filter === "free" ? free : numeric;
  const shown = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return needle ? listed.filter((c) => c.name.toLowerCase().includes(needle)) : listed;
  }, [listed, query]);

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
    for (const column of shown) if (!owner.has(column.name)) next.add(column.name);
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

  async function openTrayMenu(event: ReactMouseEvent, name: string) {
    event.preventDefault();
    const payload = picked.includes(name) ? picked : [name];
    const choice = await window.sematrix.showContextMenu([
      {
        id: "add-to-construct",
        label: selectedConstruct
          ? t("context.add_to_construct", { name: selectedConstruct })
          : t("context.add_to_selected"),
        enabled: selectedConstruct !== null,
      },
      { id: "make-construct", label: t("context.make_construct") },
    ]);
    if (choice === "add-to-construct" && selectedConstruct) {
      await addIndicators(selectedConstruct, payload);
      if (picked.includes(name)) setPicked([]);
    } else if (choice === "make-construct") {
      const first = payload[0] ?? "";
      const prefix = /^(.*?)[\s_.-]*\d+$/.exec(first)?.[1]?.trim();
      await addConstruct((prefix || first).toUpperCase(), payload);
      if (picked.includes(name)) setPicked([]);
    }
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
      </section>

      <section className="rail-block fill">
        <div className="rail-head">
          <h2>{t("tray.heading")}</h2>
          {shown.length > 0 && (
            <button className="bare link-btn" onClick={selectShown}>
              {t("tray.select_all")}
            </button>
          )}
        </div>
        <div className="segmented tray-filter" role="group" aria-label={t("tray.filter")}>
          <button
            className={filter === "free" ? "on" : ""}
            aria-pressed={filter === "free"}
            onClick={() => setFilter("free")}
          >
            {t("tray.filter_free")} <span className="filter-count">{free.length}</span>
          </button>
          <button
            className={filter === "all" ? "on" : ""}
            aria-pressed={filter === "all"}
            onClick={() => setFilter("all")}
          >
            {t("tray.filter_all")} <span className="filter-count">{numeric.length}</span>
          </button>
        </div>
        <div className="search-box">
          <IconSearch className="search-icon" />
          <input
            type="search"
            aria-label={t("tray.search")}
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
        {listed.length === 0 ? (
          <p className="quiet">{t("tray.empty")}</p>
        ) : shown.length === 0 ? (
          <p className="quiet">{t("tray.none_match")}</p>
        ) : (
          <ul className="tray" aria-label={t("tray.heading")}>
            {shown.map((column) => {
              const usedBy = owner.get(column.name);
              if (usedBy) {
                // Already in the model: not draggable; the construct name takes you to it.
                return (
                  <li key={column.name} className="used">
                    <span className="tray-used-name">{column.name}</span>
                    <button
                      className="bare tray-owner"
                      title={t("tray.go_to_construct", { name: usedBy })}
                      aria-label={t("tray.go_to_construct", { name: usedBy })}
                      onClick={() => selectConstruct(usedBy)}
                    >
                      {usedBy}
                    </button>
                  </li>
                );
              }
              return (
                <li
                  key={column.name}
                  draggable
                  onDragStart={(event) => onDragStart(event, column.name)}
                  onDoubleClick={() => {
                    if (selectedConstruct) void addIndicators(selectedConstruct, [column.name]);
                  }}
                  onContextMenu={(event) => void openTrayMenu(event, column.name)}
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
              );
            })}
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
