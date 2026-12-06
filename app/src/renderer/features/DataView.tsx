// Virtualized scrollable data grid for inspecting imported CSV / XLSX / SAV datasets.
import {
  type CSSProperties,
  type KeyboardEvent as ReactKeyboardEvent,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { useTranslation } from "react-i18next";
import type { Cell, DataPreviewResult, DatasetInfo } from "../../shared/rpc-types";
import { Splitter, usePersistedSize } from "../components/Splitter";
import { useStore } from "../store";
import { TransformPanel } from "./TransformPanel";

const CHUNK_SIZE = 100;
const OVERSCAN = 12;

function subscribeDensity(onChange: () => void): () => void {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ["data-density"] });
  return () => observer.disconnect();
}

function readRowHeight(): number {
  return document.documentElement.dataset.density === "compact" ? 22 : 26;
}

interface ChunkCache {
  chunks: Map<number, Cell[][]>;
  total: number | null;
  failed: boolean;
}

function DataGrid({ dataset }: { dataset: DatasetInfo }) {
  const { t } = useTranslation();
  const dataPath = useStore((s) => s.dataPath);
  const importData = useStore((s) => s.importData);
  const setView = useStore((s) => s.setView);
  const run = useStore((s) => s.run);
  const selectResult = useStore((s) => s.selectResult);
  const busy = useStore((s) => s.job !== null || s.engine !== "ready");
  const markers = useStore((s) => s.missingMarkers);
  const setMarkers = useStore((s) => s.setMissingMarkers);
  const reviewColumns = useStore((s) => s.setColumnsOpen);
  const [transformWidth, setTransformWidth] = usePersistedSize("sematrix-data-transform-w", 280, 220, 440);

  const rowH = useSyncExternalStore(subscribeDensity, readRowHeight);
  const scrollRef = useRef<HTMLDivElement>(null);
  const inFlightRef = useRef<Set<number>>(new Set());
  const [scrollTop, setScrollTop] = useState(0);
  const [viewHeight, setViewHeight] = useState(520);
  const [cache, setCache] = useState<ChunkCache>({ chunks: new Map(), total: null, failed: false });
  const [selected, setSelected] = useState<{ row: number; col: number } | null>(null);

  const total = cache.total ?? dataset.rows;

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const ro = new ResizeObserver((entries) => {
      const h = entries[0]?.contentRect.height;
      if (typeof h === "number" && h > 0) setViewHeight(h);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const startRow = Math.max(0, Math.floor(scrollTop / rowH) - OVERSCAN);
  const endRow = Math.min(total, Math.ceil((scrollTop + viewHeight) / rowH) + OVERSCAN);
  const firstChunk = Math.floor(startRow / CHUNK_SIZE);
  const lastChunk = endRow > startRow ? Math.floor((endRow - 1) / CHUNK_SIZE) : firstChunk;

  // A reply is always kept: the grid is remounted per dataset_id (key), so it belongs to this data
  // set. Dropping it when the effect re-ran (StrictMode, a new viewport) left the chunk marked in
  // flight but never stored, and the grid stayed empty until a scroll asked for another chunk.
  useEffect(() => {
    const missing: number[] = [];
    for (let c = firstChunk; c <= lastChunk; c++) {
      if (!cache.chunks.has(c) && !inFlightRef.current.has(c)) missing.push(c);
    }
    for (const chunkIdx of missing) {
      inFlightRef.current.add(chunkIdx);
      void window.sematrix
        .call<DataPreviewResult>("data.preview", {
          dataset_id: dataset.dataset_id,
          offset: chunkIdx * CHUNK_SIZE,
          limit: CHUNK_SIZE,
        })
        .then((reply) => {
          inFlightRef.current.delete(chunkIdx);
          setCache((prev) => {
            if (!reply.ok) {
              return prev.chunks.size === 0 ? { ...prev, failed: true } : prev;
            }
            const nextChunks = new Map(prev.chunks);
            nextChunks.set(chunkIdx, reply.result.rows);
            return {
              chunks: nextChunks,
              total: reply.result.total_rows,
              failed: false,
            };
          });
        });
    }
  }, [dataset.dataset_id, firstChunk, lastChunk, cache.chunks]);

  async function describe() {
    const result = await run("data.describe");
    if (result) {
      selectResult(result.result_id);
      setView("results");
    }
  }

  // A project opened from disk knows the file's name only, so the file is picked again.
  async function reread() {
    const path = dataPath ?? (await window.sematrix.openDataFile());
    if (path) await importData(path, { reread: path.endsWith(dataset.file) });
  }

  function rowAt(rowIndex: number): Cell[] | undefined {
    const chunk = cache.chunks.get(Math.floor(rowIndex / CHUNK_SIZE));
    return chunk?.[rowIndex % CHUNK_SIZE];
  }

  function cellText(cell: Cell | undefined): string {
    if (cell === undefined) return "";
    return cell === null ? t("data.missing_cell") : String(cell);
  }

  function ensureRowVisible(rowIndex: number) {
    const el = scrollRef.current;
    if (!el) return;
    const headHeight = el.querySelector("thead")?.getBoundingClientRect().height ?? 32;
    const top = rowIndex * rowH;
    const bottom = top + rowH;
    if (top < el.scrollTop) {
      el.scrollTop = top;
    } else if (bottom > el.scrollTop + el.clientHeight - headHeight) {
      el.scrollTop = Math.max(0, bottom - (el.clientHeight - headHeight));
    }
  }

  function onGridKeyDown(event: ReactKeyboardEvent<HTMLDivElement>) {
    if (total === 0 || dataset.columns.length === 0) return;
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "c") {
      if (!selected || window.getSelection()?.toString()) return;
      const row = rowAt(selected.row);
      if (!row) return;
      event.preventDefault();
      void navigator.clipboard.writeText(cellText(row[selected.col]));
      return;
    }
    const maxRow = total - 1;
    const maxCol = dataset.columns.length - 1;
    let nextRow = selected?.row ?? 0;
    let nextCol = selected?.col ?? 0;
    if (event.key === "ArrowDown") nextRow = Math.min(maxRow, nextRow + 1);
    else if (event.key === "ArrowUp") nextRow = Math.max(0, nextRow - 1);
    else if (event.key === "ArrowRight") nextCol = Math.min(maxCol, nextCol + 1);
    else if (event.key === "ArrowLeft") nextCol = Math.max(0, nextCol - 1);
    else return;
    event.preventDefault();
    setSelected({ row: nextRow, col: nextCol });
    ensureRowVisible(nextRow);
  }

  async function onCellContextMenu(event: React.MouseEvent, rowIndex: number, colIndex: number) {
    event.preventDefault();
    setSelected({ row: rowIndex, col: colIndex });
    scrollRef.current?.focus();
    const row = rowAt(rowIndex);
    if (!row) return;
    const choice = await window.sematrix.showContextMenu([
      { id: "copy-cell", label: t("context.copy_cell") },
      { id: "copy-row", label: t("context.copy_row") },
    ]);
    if (choice === "copy-cell") {
      await navigator.clipboard.writeText(cellText(row[colIndex]));
    } else if (choice === "copy-row") {
      await navigator.clipboard.writeText(row.map((c) => cellText(c)).join("\t"));
    }
  }

  const labels = (dataset.options?.column_labels ?? {}) as Record<string, string>;
  const opts = (dataset.options ?? {}) as {
    sheets?: string[];
    sheet?: string;
    header_row?: number;
  };
  const sheets = Array.isArray(opts.sheets) ? opts.sheets : [];
  const loadingVisible = !cache.failed && cache.chunks.size === 0 && total > 0;
  const colCount = dataset.columns.length + 1;
  const topPad = startRow * rowH;
  const bottomPad = Math.max(0, (total - endRow) * rowH);
  const visibleIndices = useMemo(() => {
    const out: number[] = [];
    for (let i = startRow; i < endRow; i++) out.push(i);
    return out;
  }, [startRow, endRow]);

  return (
    <div className="data-view">
      <header className="data-bar">
        <div className="data-meta">
          <strong>{dataset.file}</strong>
          <span className="quiet">
            {dataset.source_rows !== undefined && dataset.source_rows !== dataset.rows
              ? t("data.summary_filtered", {
                  rows: dataset.rows,
                  total: dataset.source_rows,
                  cols: dataset.columns.length,
                })
              : t("data.summary", { rows: dataset.rows, cols: dataset.columns.length })}
          </span>
          {sheets.length > 0 && dataPath && (
            <label className="quiet">
              {t("data.sheet")}{" "}
              <select
                value={String(opts.sheet ?? sheets[0])}
                disabled={busy}
                onChange={(e) =>
                  void importData(dataPath, {
                    sheet: e.target.value,
                    headerRow: opts.header_row ?? 0,
                  })
                }
              >
                {sheets.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </label>
          )}
          {sheets.length > 0 && dataPath && (
            <label className="quiet">
              {t("data.header_row")}{" "}
              <input
                type="number"
                min={1}
                style={{ width: "4rem" }}
                value={(opts.header_row ?? 0) + 1}
                disabled={busy}
                onChange={(e) => {
                  const row1 = Math.max(1, Number(e.target.value) || 1);
                  void importData(dataPath, {
                    sheet: typeof opts.sheet === "string" ? opts.sheet : undefined,
                    headerRow: row1 - 1,
                  });
                }}
              />
            </label>
          )}
          <label className="quiet data-markers" title={t("data.missing_markers_hint")}>
            {t("data.missing_markers")}
            <span className="joined">
              <input value={markers} onChange={(e) => setMarkers(e.target.value)} />
              <button disabled={busy} onClick={() => void reread()}>
                {t("data.reimport")}
              </button>
            </span>
          </label>
        </div>
        <button disabled={busy} onClick={() => reviewColumns(true)}>
          {t("columns.open")}
        </button>
        <button className="primary-soft" disabled={busy} onClick={() => void describe()}>
          {t("data.describe")}
        </button>
        <div className="data-pager">
          <span className="quiet">
            {selected
              ? `R${selected.row + 1}, ${dataset.columns[selected.col]?.name ?? ""}`
              : t("data.row_count", { count: total })}
          </span>
        </div>
      </header>
      <div className="data-body" style={{ "--transform-rail-w": `${transformWidth}px` } as CSSProperties}>
        <div
          ref={scrollRef}
          className="data-scroll"
          tabIndex={0}
          onScroll={(e) => setScrollTop(e.currentTarget.scrollTop)}
          onKeyDown={onGridKeyDown}
        >
          <table className="data-grid">
            <thead>
              <tr>
                <th className="row-num">#</th>
                {dataset.columns.map((col) => (
                  <th key={col.name} title={labels[col.name]}>
                    <div className="col-head">
                      <span>{col.name}</span>
                      <span className={`col-type ${col.type}`}>{col.type === "numeric" ? "123" : "Abc"}</span>
                    </div>
                    {labels[col.name] && <div className="col-label">{labels[col.name]}</div>}
                    {col.missing > 0 && (
                      <div className="col-missing">{t("data.col_missing", { count: col.missing })}</div>
                    )}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {topPad > 0 && (
                <tr className="grid-spacer" aria-hidden="true">
                  <td colSpan={colCount} style={{ height: topPad }} />
                </tr>
              )}
              {visibleIndices.map((rowIndex) => {
                const row = rowAt(rowIndex);
                return (
                  <tr key={rowIndex}>
                    <td className="row-num">{rowIndex + 1}</td>
                    {dataset.columns.map((col, j) => {
                      const cell = row ? row[j] : undefined;
                      const isPicked = selected?.row === rowIndex && selected.col === j;
                      const cls = [row && cell === null ? "missing" : "", isPicked ? "selected-cell" : ""]
                        .filter(Boolean)
                        .join(" ");
                      return (
                        <td
                          key={col.name}
                          className={cls || undefined}
                          onClick={() => {
                            setSelected({ row: rowIndex, col: j });
                            scrollRef.current?.focus();
                          }}
                          onContextMenu={(e) => void onCellContextMenu(e, rowIndex, j)}
                        >
                          {row ? (cell === null ? t("data.missing_cell") : String(cell)) : ""}
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
              {bottomPad > 0 && (
                <tr className="grid-spacer" aria-hidden="true">
                  <td colSpan={colCount} style={{ height: bottomPad }} />
                </tr>
              )}
            </tbody>
          </table>
          {loadingVisible && (
            <p className="data-state quiet" role="status">
              {t("data.loading")}
            </p>
          )}
          {cache.failed && <p className="data-state problem">{t("data.preview_failed")}</p>}
        </div>
        <Splitter
          side="right"
          size={transformWidth}
          min={220}
          max={440}
          setSize={setTransformWidth}
          label={t("app.resize_right")}
        />
        <TransformPanel />
      </div>
    </div>
  );
}

export function DataView() {
  const { t } = useTranslation();
  const dataset = useStore((s) => s.dataset);
  const setView = useStore((s) => s.setView);

  if (!dataset) {
    return (
      <div className="results-empty">
        <h2>{t("data.none_title")}</h2>
        <p>{t("tray.no_data")}</p>
        <button className="primary-soft" onClick={() => setView("model")}>
          {t("results.to_model")}
        </button>
      </div>
    );
  }

  return <DataGrid key={dataset.dataset_id} dataset={dataset} />;
}
