// Paginated data grid for inspecting imported CSV / XLSX / SAV datasets.
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import type { DataPreviewResult } from "../../shared/rpc-types";
import { useStore } from "../store";
import { TransformPanel } from "./TransformPanel";

const PAGE_SIZE = 50;

export function DataView() {
  const { t } = useTranslation();
  const dataset = useStore((s) => s.dataset);
  const dataPath = useStore((s) => s.dataPath);
  const importData = useStore((s) => s.importData);
  const setView = useStore((s) => s.setView);
  const run = useStore((s) => s.run);
  const selectResult = useStore((s) => s.selectResult);
  const busy = useStore((s) => s.job !== null || s.engine !== "ready");
  const [offsetState, setOffsetState] = useState<{ datasetId: string | null; offset: number }>({
    datasetId: dataset?.dataset_id ?? null,
    offset: 0,
  });
  const offset = offsetState.datasetId === (dataset?.dataset_id ?? null) ? offsetState.offset : 0;
  const setOffset = (next: number) =>
    setOffsetState({ datasetId: dataset?.dataset_id ?? null, offset: next });
  const markers = useStore((s) => s.missingMarkers);
  const setMarkers = useStore((s) => s.setMissingMarkers);
  const reviewColumns = useStore((s) => s.setColumnsOpen);
  const [loaded, setLoaded] = useState<{ key: string; page: DataPreviewResult | null } | null>(null);
  const pageKey = `${dataset?.dataset_id}:${offset}`;
  const loading = loaded?.key !== pageKey;
  const preview = loading ? null : (loaded?.page ?? null);

  useEffect(() => {
    if (!dataset) return;
    let cancelled = false;
    void window.semora
      .call<DataPreviewResult>("data.preview", {
        dataset_id: dataset.dataset_id,
        offset,
        limit: PAGE_SIZE,
      })
      .then((reply) => {
        if (cancelled) return;
        setLoaded({ key: `${dataset.dataset_id}:${offset}`, page: reply.ok ? reply.result : null });
      });
    return () => {
      cancelled = true;
    };
  }, [dataset, offset]);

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

  async function describe() {
    const result = await run("data.describe");
    if (result) {
      selectResult(result.result_id);
      setView("results");
    }
  }

  // A project opened from disk knows the file's name only, so the file is picked again.
  async function reread() {
    const path = dataPath ?? (await window.semora.openDataFile());
    if (path) await importData(path, { reread: path.endsWith(dataset?.file ?? "") });
  }

  const labels = (dataset.options?.column_labels ?? {}) as Record<string, string>;
  const total = preview?.total_rows ?? dataset.rows;
  const pageStart = offset + 1;
  const pageEnd = Math.min(total, offset + (preview?.rows.length ?? 0));

  const opts = (dataset.options ?? {}) as {
    sheets?: string[];
    sheet?: string;
    header_row?: number;
  };
  const sheets = Array.isArray(opts.sheets) ? opts.sheets : [];

  return (
    <div className="data-view">
      <header className="data-bar">
        <div className="data-meta">
          <strong>{dataset.file}</strong>
          <span className="quiet">
            {t("data.summary", { rows: dataset.rows, cols: dataset.columns.length })}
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
          <span className="quiet">{total > 0 ? `${pageStart}–${pageEnd} / ${total}` : "0 / 0"}</span>
          <button
            aria-label={t("data.previous_page")}
            disabled={offset === 0 || loading}
            onClick={() => setOffset(Math.max(0, offset - PAGE_SIZE))}
          >
            ←
          </button>
          <button
            aria-label={t("data.next_page")}
            disabled={offset + PAGE_SIZE >= total || loading}
            onClick={() => setOffset(offset + PAGE_SIZE)}
          >
            →
          </button>
        </div>
      </header>
      <div className="data-body">
        <div className="data-scroll">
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
              {(preview?.rows ?? []).map((row, idx) => (
                <tr key={offset + idx}>
                  <td className="row-num">{offset + idx + 1}</td>
                  {row.map((cell, j) => (
                    <td key={j} className={cell === null ? "missing" : ""}>
                      {cell === null ? t("data.missing_cell") : String(cell)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
          {loading && (
            <p className="data-state quiet" role="status">
              {t("data.loading")}
            </p>
          )}
          {!loading && !preview && <p className="data-state problem">{t("data.preview_failed")}</p>}
        </div>
        <TransformPanel />
      </div>
    </div>
  );
}
