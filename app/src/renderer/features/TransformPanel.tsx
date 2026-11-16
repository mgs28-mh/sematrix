// Data transformations (docs/06): reverse code and composite scores, applied by the engine to the
// imported data set. The UI only edits the list of steps; undo drops the last one.
import { useState } from "react";
import { useTranslation } from "react-i18next";
import type { TransformOperation } from "../../shared/rpc-types";
import { useStore } from "../store";

function pickMany(select: HTMLSelectElement): string[] {
  return [...select.selectedOptions].map((o) => o.value);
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
  const [min, setMin] = useState(1);
  const [max, setMax] = useState(5);
  const [scoreCols, setScoreCols] = useState<string[]>([]);
  const [scoreName, setScoreName] = useState("");
  const [fn, setFn] = useState<"mean" | "sum">("mean");
  if (!dataset) return null;

  const numeric = dataset.columns.filter((c) => c.type === "numeric").map((c) => c.name);
  const chosenDemo = demographics ?? dataset.columns.filter((c) => c.type === "text").map((c) => c.name);
  const add = (op: TransformOperation) => void setTransforms([...transforms, op]);
  const describe = (op: TransformOperation) =>
    op.op === "reverse"
      ? t("transform.step_reverse", { columns: (op.columns ?? []).join(", "), min: op.min, max: op.max })
      : t("transform.step_compute", {
          name: op.name,
          fn: op.fn === "sum" ? t("transform.fn_sum") : t("transform.fn_mean"),
          columns: (op.columns ?? []).join(", "),
        });

  return (
    <aside className="transform-panel">
      <h2>{t("transform.transform")}</h2>

      <section>
        <h3 title={t("transform.reverse_hint")}>{t("transform.reverse")}</h3>
        <select
          multiple
          size={5}
          aria-label={t("transform.columns")}
          value={reverseCols}
          onChange={(e) => setReverseCols(pickMany(e.currentTarget))}
        >
          {numeric.map((name) => (
            <option key={name}>{name}</option>
          ))}
        </select>
        <div className="transform-row">
          <label>
            {t("transform.min")}
            <input type="number" value={min} onChange={(e) => setMin(Number(e.target.value))} />
          </label>
          <label>
            {t("transform.max")}
            <input type="number" value={max} onChange={(e) => setMax(Number(e.target.value))} />
          </label>
          <button
            disabled={busy || reverseCols.length === 0 || !(min < max)}
            onClick={() => {
              add({ op: "reverse", columns: reverseCols, min, max });
              setReverseCols([]);
            }}
          >
            {t("transform.apply")}
          </button>
        </div>
        <p className="quiet">{t("transform.reverse_hint")}</p>
      </section>

      <section>
        <h3>{t("transform.compute")}</h3>
        <input
          placeholder={t("transform.compute_name")}
          value={scoreName}
          onChange={(e) => setScoreName(e.target.value)}
        />
        <select
          multiple
          size={5}
          aria-label={t("transform.columns")}
          value={scoreCols}
          onChange={(e) => setScoreCols(pickMany(e.currentTarget))}
        >
          {numeric.map((name) => (
            <option key={name}>{name}</option>
          ))}
        </select>
        <div className="transform-row">
          <select value={fn} onChange={(e) => setFn(e.target.value === "sum" ? "sum" : "mean")}>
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
      </section>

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
        <div className="transform-row">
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

      <section>
        <h3>{t("transform.demographics")}</h3>
        <select
          multiple
          size={5}
          aria-label={t("transform.demographics")}
          value={chosenDemo}
          onChange={(e) => setDemographics(pickMany(e.currentTarget))}
        >
          {dataset.columns.map((c) => (
            <option key={c.name}>{c.name}</option>
          ))}
        </select>
        <p className="quiet">{t("transform.demographics_hint")}</p>
      </section>
    </aside>
  );
}
