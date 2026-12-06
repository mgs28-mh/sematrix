// Data transformations (docs/06): reverse code, composite scores and case filter (ADR-062), applied
// by the engine to the imported data set. The UI only edits the list of steps; undo drops the last one.
import { useState } from "react";
import { useTranslation } from "react-i18next";
import type { DatasetColumn, FilterCondition, TransformOperation } from "../../shared/rpc-types";
import { defaultKind } from "../lib/columns";
import { useStore } from "../store";

/** Scrollable checkbox list: every option visible and readable, unlike a native multi-select. */
function ColumnPicker({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: string[];
  value: string[];
  onChange: (next: string[]) => void;
}) {
  const { t } = useTranslation();
  const chosen = new Set(value);
  return (
    <div className="column-picker">
      <div className="column-picker-list" role="group" aria-label={label}>
        {options.map((name) => (
          <label key={name} className="column-picker-item">
            <input
              type="checkbox"
              checked={chosen.has(name)}
              onChange={(e) =>
                onChange(e.target.checked ? [...value, name] : value.filter((v) => v !== name))
              }
            />
            <span>{name}</span>
          </label>
        ))}
      </div>
      <div className="column-picker-foot">
        <span>{t("transform.selected", { count: value.length })}</span>
        {value.length > 0 && (
          <button type="button" className="link-button" onClick={() => onChange([])}>
            {t("transform.clear")}
          </button>
        )}
      </div>
    </div>
  );
}

type Operator = FilterCondition["operator"];
const COMPARE: Operator[] = ["eq", "ne", "lt", "le", "gt", "ge"];
const PRESENCE: Operator[] = ["missing", "present"];
/** A text column compares categories only; the engine refuses < and > on it as well. */
const operatorsFor = (column: DatasetColumn | undefined): Operator[] =>
  column?.type === "text" ? ["eq", "ne", ...PRESENCE] : [...COMPARE, ...PRESENCE];
const needsValue = (op: Operator) => !PRESENCE.includes(op);

/** Conditions of one "select cases" step; the engine keeps the rows that meet all or any. */
function FilterBuilder({
  columns,
  busy,
  onApply,
}: {
  columns: DatasetColumn[];
  busy: boolean;
  onApply: (op: TransformOperation) => void;
}) {
  const { t } = useTranslation();
  const blank = (): FilterCondition => ({ column: "", operator: "eq", value: "" });
  const [conditions, setConditions] = useState<FilterCondition[]>([blank()]);
  const [combine, setCombine] = useState<"all" | "any">("all");
  const update = (i: number, patch: Partial<FilterCondition>) =>
    setConditions(conditions.map((c, j) => (j === i ? { ...c, ...patch } : c)));
  const ready = conditions.every(
    (c) => c.column !== "" && (!needsValue(c.operator) || (c.value ?? "").trim() !== ""),
  );

  return (
    <>
      {conditions.map((cond, i) => {
        const ops = operatorsFor(columns.find((c) => c.name === cond.column));
        return (
          <div key={i} className="filter-condition">
            <select
              aria-label={t("transform.filter_column")}
              value={cond.column}
              onChange={(e) => {
                const next = operatorsFor(columns.find((c) => c.name === e.target.value));
                update(i, {
                  column: e.target.value,
                  operator: next.includes(cond.operator) ? cond.operator : "eq",
                });
              }}
            >
              <option value="" disabled>
                {t("transform.filter_column")}
              </option>
              {columns.map((c) => (
                <option key={c.name} value={c.name}>
                  {c.name}
                </option>
              ))}
            </select>
            <div className="transform-row">
              <select
                aria-label={t("transform.filter_operator")}
                value={cond.operator}
                onChange={(e) => update(i, { operator: e.target.value as Operator })}
              >
                {ops.map((op) => (
                  <option key={op} value={op}>
                    {t(`transform.op_${op}`)}
                  </option>
                ))}
              </select>
              {needsValue(cond.operator) && (
                <input
                  className="filter-value"
                  aria-label={t("transform.filter_value")}
                  placeholder={t("transform.filter_value")}
                  value={cond.value ?? ""}
                  onChange={(e) => update(i, { value: e.target.value })}
                />
              )}
              {conditions.length > 1 && (
                <button
                  type="button"
                  className="btn-icon"
                  aria-label={t("transform.filter_remove")}
                  title={t("transform.filter_remove")}
                  onClick={() => setConditions(conditions.filter((_, j) => j !== i))}
                >
                  ×
                </button>
              )}
            </div>
          </div>
        );
      })}
      <button type="button" className="link-button" onClick={() => setConditions([...conditions, blank()])}>
        {t("transform.filter_add")}
      </button>
      {conditions.length > 1 && (
        <select
          className="filter-combine"
          aria-label={t("transform.combine_all")}
          value={combine}
          onChange={(e) => setCombine(e.target.value === "any" ? "any" : "all")}
        >
          <option value="all">{t("transform.combine_all")}</option>
          <option value="any">{t("transform.combine_any")}</option>
        </select>
      )}
      <div className="transform-row">
        <button
          disabled={busy || !ready}
          onClick={() => {
            onApply({
              op: "filter",
              combine,
              conditions: conditions.map((c) =>
                needsValue(c.operator)
                  ? { column: c.column, operator: c.operator, value: (c.value ?? "").trim() }
                  : { column: c.column, operator: c.operator },
              ),
            });
            setConditions([blank()]);
            setCombine("all");
          }}
        >
          {t("transform.apply")}
        </button>
      </div>
      <p className="quiet">{t("transform.filter_hint")}</p>
    </>
  );
}

export function TransformPanel() {
  const { t } = useTranslation();
  const dataset = useStore((s) => s.dataset);
  const transforms = useStore((s) => s.transforms);
  const setTransforms = useStore((s) => s.setTransforms);
  const demographics = useStore((s) => s.demographics);
  const setDemographics = useStore((s) => s.setDemographics);
  const busy = useStore((s) => s.engine !== "ready" || s.job !== null);
  const [reverseCols, setReverseCols] = useState<string[]>([]);
  // No default scale: a silent 1-5 on 1-7 data would reverse-code wrongly (docs/06).
  const [min, setMin] = useState("");
  const [max, setMax] = useState("");
  const [scoreCols, setScoreCols] = useState<string[]>([]);
  const [scoreName, setScoreName] = useState("");
  const [fn, setFn] = useState<"mean" | "sum">("mean");
  if (!dataset) return null;

  const numeric = dataset.columns.filter((c) => c.type === "numeric").map((c) => c.name);
  const chosenDemo =
    demographics ??
    dataset.columns.filter((c) => c.type === "text" && defaultKind(c) !== "id").map((c) => c.name);
  const add = (op: TransformOperation) => void setTransforms([...transforms, op]);
  const describe = (op: TransformOperation) => {
    if (op.op === "reverse")
      return t("transform.step_reverse", {
        columns: (op.columns ?? []).join(", "),
        min: op.min,
        max: op.max,
      });
    if (op.op === "filter")
      return t("transform.step_filter", {
        conditions: (op.conditions ?? [])
          .map((c) =>
            [c.column, t(`transform.op_${c.operator}`), needsValue(c.operator) ? c.value : ""]
              .filter(Boolean)
              .join(" "),
          )
          .join(t(op.combine === "any" ? "transform.join_any" : "transform.join_all")),
      });
    return t("transform.step_compute", {
      name: op.name,
      fn: op.fn === "sum" ? t("transform.fn_sum") : t("transform.fn_mean"),
      columns: (op.columns ?? []).join(", "),
    });
  };

  return (
    <aside className="transform-panel">
      <h2>{t("transform.transform")}</h2>

      <details>
        <summary title={t("transform.reverse_hint")}>{t("transform.reverse")}</summary>
        <ColumnPicker
          label={t("transform.columns")}
          options={numeric}
          value={reverseCols}
          onChange={setReverseCols}
        />
        <div className="transform-row">
          <label>
            {t("transform.min")}
            <input type="number" placeholder="1" value={min} onChange={(e) => setMin(e.target.value)} />
          </label>
          <label>
            {t("transform.max")}
            <input type="number" placeholder="7" value={max} onChange={(e) => setMax(e.target.value)} />
          </label>
          <button
            disabled={
              busy || reverseCols.length === 0 || min === "" || max === "" || !(Number(min) < Number(max))
            }
            onClick={() => {
              add({ op: "reverse", columns: reverseCols, min: Number(min), max: Number(max) });
              setReverseCols([]);
            }}
          >
            {t("transform.apply")}
          </button>
        </div>
        <p className="quiet">{t("transform.reverse_hint")}</p>
      </details>

      <details>
        <summary>{t("transform.compute")}</summary>
        <input
          aria-label={t("transform.compute_name")}
          placeholder={t("transform.compute_name")}
          value={scoreName}
          onChange={(e) => setScoreName(e.target.value)}
        />
        <ColumnPicker
          label={t("transform.columns")}
          options={numeric}
          value={scoreCols}
          onChange={setScoreCols}
        />
        <div className="transform-row">
          <select
            aria-label={t("transform.compute")}
            value={fn}
            onChange={(e) => setFn(e.target.value === "sum" ? "sum" : "mean")}
          >
            <option value="mean">{t("transform.fn_mean")}</option>
            <option value="sum">{t("transform.fn_sum")}</option>
          </select>
          <button
            disabled={busy || scoreCols.length === 0 || !scoreName.trim()}
            onClick={() => {
              add({ op: "compute", name: scoreName.trim(), columns: scoreCols, fn });
              setScoreName("");
              setScoreCols([]);
            }}
          >
            {t("transform.apply")}
          </button>
        </div>
      </details>

      <details>
        <summary>{t("transform.filter")}</summary>
        <FilterBuilder columns={dataset.columns} busy={busy} onApply={add} />
      </details>

      <section>
        <h3>{t("transform.steps")}</h3>
        {transforms.length === 0 ? (
          <p className="quiet">{t("transform.no_steps")}</p>
        ) : (
          <ol className="transform-steps">
            {transforms.map((op, i) => (
              <li key={i}>{describe(op)}</li>
            ))}
          </ol>
        )}
        <div className="transform-row transform-actions">
          <button
            disabled={busy || transforms.length === 0}
            onClick={() => void setTransforms(transforms.slice(0, -1))}
          >
            {t("transform.undo")}
          </button>
          <button disabled={busy || transforms.length === 0} onClick={() => void setTransforms([])}>
            {t("transform.reset")}
          </button>
        </div>
      </section>

      <details>
        <summary>{t("transform.demographics")}</summary>
        <ColumnPicker
          label={t("transform.demographics")}
          options={dataset.columns.map((c) => c.name)}
          value={chosenDemo}
          onChange={setDemographics}
        />
        <p className="quiet">{t("transform.demographics_hint")}</p>
      </details>
    </aside>
  );
}
