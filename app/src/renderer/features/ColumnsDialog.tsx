// The preview after import: first rows, level and role of each column (docs/06, W5.1). The
// engine suggests; nothing is saved until the user confirms.
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import type { DataPreviewResult, DatasetInfo } from "../../shared/rpc-types";
import { AppDialog } from "../components/AppDialog";
import { type ColumnKind, type ColumnRole, KINDS, initialRoles, roleForKind, rolesFor } from "../lib/columns";
import { useStore } from "../store";

const SAMPLE_ROWS = 5;

function Review({ dataset, onClose }: { dataset: DatasetInfo; onClose: () => void }) {
  const { t } = useTranslation();
  const saved = useStore((s) => s.columnRoles);
  const demographics = useStore((s) => s.demographics);
  const apply = useStore((s) => s.applyColumnRoles);
  const dataPath = useStore((s) => s.dataPath);
  const importData = useStore((s) => s.importData);
  const markers = useStore((s) => s.missingMarkers);
  const setMarkers = useStore((s) => s.setMissingMarkers);
  const busy = useStore((s) => s.job !== null || s.engine !== "ready");
  const [draft, setDraft] = useState(() => initialRoles(dataset.columns, saved, demographics));
  const [rows, setRows] = useState<DataPreviewResult["rows"] | null>(null);

  useEffect(() => {
    let cancelled = false;
    void window.sematrix
      .call<DataPreviewResult>("data.preview", { dataset_id: dataset.dataset_id, limit: SAMPLE_ROWS })
      .then((reply) => {
        if (!cancelled) setRows(reply.ok ? reply.result.rows : []);
      });
    return () => {
      cancelled = true;
    };
  }, [dataset.dataset_id]);

  const count = (role: ColumnRole) => Object.values(draft).filter((c) => c.role === role).length;

  return (
    <AppDialog
      open
      wide
      onClose={onClose}
      title={t("columns.title", { file: dataset.file })}
      actions={
        <>
          <p className="run-reason" role="status">
            {t("columns.summary", {
              indicators: count("indicator"),
              profile: count("demographic"),
              ignored: count("ignore"),
            })}
          </p>
          <button type="button" className="btn-secondary" onClick={onClose}>
            {t("columns.later")}
          </button>
          <button type="button" className="btn-primary" onClick={() => apply(draft)}>
            {t("columns.confirm")}
          </button>
        </>
      }
    >
      <p>{t("columns.body")}</p>
      {dataPath && (
        <div className="setting">
          <label htmlFor="column-markers">{t("data.missing_markers")}</label>
          <span className="joined">
            <input id="column-markers" value={markers} onChange={(e) => setMarkers(e.target.value)} />
            <button type="button" disabled={busy} onClick={() => void importData(dataPath, { reread: true })}>
              {t("data.reimport")}
            </button>
          </span>
        </div>
      )}
      <div className="columns-scroll" tabIndex={0} role="region" aria-label={t("columns.table")}>
        <table className="columns-table">
          <thead>
            <tr>
              <th scope="col">{t("columns.column")}</th>
              <th scope="col">{t("columns.kind")}</th>
              <th scope="col">{t("columns.role")}</th>
              <th scope="col">{t("columns.missing")}</th>
              <th scope="col">{t("columns.sample")}</th>
            </tr>
          </thead>
          <tbody>
            {dataset.columns.map((column, at) => {
              const value = draft[column.name];
              if (!value) return null;
              const kinds =
                column.type === "numeric" ? KINDS : KINDS.filter((k) => k !== "numeric" && k !== "ordinal");
              return (
                <tr key={column.name}>
                  <th scope="row">{column.name}</th>
                  <td>
                    <select
                      aria-label={`${t("columns.kind")}: ${column.name}`}
                      value={value.kind}
                      onChange={(e) => {
                        const kind = e.target.value as ColumnKind;
                        setDraft({ ...draft, [column.name]: { kind, role: roleForKind(kind, column) } });
                      }}
                    >
                      {kinds.map((kind) => (
                        <option key={kind} value={kind}>
                          {t(`columns.kinds.${kind}`)}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td>
                    <select
                      aria-label={`${t("columns.role")}: ${column.name}`}
                      value={value.role}
                      onChange={(e) =>
                        setDraft({
                          ...draft,
                          [column.name]: { ...value, role: e.target.value as ColumnRole },
                        })
                      }
                    >
                      {rolesFor(column).map((role) => (
                        <option key={role} value={role}>
                          {t(`columns.roles.${role}`)}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className="num">{column.missing}</td>
                  <td className="columns-sample">
                    {rows === null
                      ? t("data.loading")
                      : rows.length === 0
                        ? t("data.preview_failed")
                        : rows.map((row) => String(row[at] ?? t("data.missing_cell"))).join(", ")}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </AppDialog>
  );
}

export function ColumnsDialog() {
  const dataset = useStore((s) => s.dataset);
  const open = useStore((s) => s.columnsOpen);
  const setOpen = useStore((s) => s.setColumnsOpen);
  if (!open || !dataset) return null;
  // Read again with other markers: another data set, so the draft starts again from it.
  return <Review key={dataset.dataset_id} dataset={dataset} onClose={() => setOpen(false)} />;
}
