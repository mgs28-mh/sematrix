// Grouping column and its levels, picked from the values that are in the data.
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { useStore } from "../../store";

interface Levels {
  levels: { value: string; n: number }[];
  missing: number;
  too_many: boolean;
}

export interface Groups {
  variable: string;
  levels: string[];
}

export function GroupPicker({ value, onChange }: { value: Groups; onChange: (next: Groups) => void }) {
  const { t } = useTranslation();
  const dataset = useStore((s) => s.dataset);
  const [found, setFound] = useState<{ key: string; data: Levels | null } | null>(null);
  const roles = useStore((s) => s.columnRoles);
  // Columns marked "Kelompok" in the preview come first.
  const rank = (name: string) => (roles[name]?.role === "group" ? 0 : 1);
  const columns = [...(dataset?.columns ?? [])].sort((a, b) => rank(a.name) - rank(b.name));
  const id = dataset?.dataset_id;
  const key = `${id}:${value.variable}`;

  useEffect(() => {
    if (!id || !value.variable) return;
    let cancelled = false;
    void window.sematrix
      .call<Levels>("data.levels", { dataset_id: id, column: value.variable })
      .then((reply) => {
        if (!cancelled) setFound({ key: `${id}:${value.variable}`, data: reply.ok ? reply.result : null });
      });
    return () => {
      cancelled = true;
    };
  }, [id, value.variable]);

  const shown = found?.key === key ? found : null;

  function toggle(level: string, on: boolean) {
    const levels = on ? [...value.levels, level] : value.levels.filter((x) => x !== level);
    onChange({ variable: value.variable, levels });
  }

  return (
    <fieldset className="setting-set">
      <legend>{t("run.groups_heading")}</legend>
      <label className="setting">
        <span>{t("run.group_var")}</span>
        <select value={value.variable} onChange={(e) => onChange({ variable: e.target.value, levels: [] })}>
          <option value="">{t("run.choose_column")}</option>
          {columns.map((column) => (
            <option key={column.name} value={column.name}>
              {column.name}
            </option>
          ))}
        </select>
      </label>
      {value.variable && !shown && <p className="quiet">{t("run.levels_loading")}</p>}
      {shown && !shown.data && <p className="problem">{t("run.levels_failed")}</p>}
      {shown?.data?.too_many && <p className="problem">{t("run.levels_too_many")}</p>}
      {shown?.data && !shown.data.too_many && (
        <ul className="level-list" aria-label={t("run.group_levels")}>
          {shown.data.levels.map((level) => (
            <li key={level.value}>
              <label className="check">
                <input
                  type="checkbox"
                  checked={value.levels.includes(level.value)}
                  disabled={level.n < 5}
                  onChange={(e) => toggle(level.value, e.target.checked)}
                />
                <span>{level.value}</span>
                <span className="quiet">
                  n = {level.n}
                  {level.n < 5 && `, ${t("run.level_too_small")}`}
                </span>
              </label>
            </li>
          ))}
          {shown.data.missing > 0 && (
            <li className="quiet">{t("run.levels_missing", { count: shown.data.missing })}</li>
          )}
        </ul>
      )}
    </fieldset>
  );
}
