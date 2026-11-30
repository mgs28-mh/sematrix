// Two results side by side (docs/05 section 5). The engine does the subtraction.
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { formatNumber } from "../lib/format";
import { KIND_NAME } from "../lib/kinds";
import { useStore } from "../store";

interface Row {
  section: string;
  key: string;
  first: number | null;
  second: number | null;
  difference: number | null;
  large: boolean;
}

const COMPARABLE = new Set(["pls.run", "pls.bootstrap", "pls.plsc", "pls.plsc_bootstrap", "cb.run"]);
const show = (value: number | null) => (value === null ? "" : formatNumber(value));

export function CompareView() {
  const { t } = useTranslation();
  const results = useStore((s) => s.results);
  const variants = useStore((s) => s.variants);
  const resultVariants = useStore((s) => s.resultVariants);
  const list = results.filter((r) => COMPARABLE.has(r.kind));
  const [firstId, setFirstId] = useState(list[1]?.result_id ?? "");
  const [secondId, setSecondId] = useState(list[0]?.result_id ?? "");
  const [answer, setAnswer] = useState<{ key: string; rows: Row[] | null } | null>(null);

  useEffect(() => {
    if (!firstId || !secondId || firstId === secondId) return;
    let cancelled = false;
    void window.sematrix
      .call<{ rows: Row[] }>("result.compare", { first_id: firstId, second_id: secondId })
      .then((reply) => {
        if (!cancelled)
          setAnswer({ key: `${firstId}:${secondId}`, rows: reply.ok ? reply.result.rows : null });
      });
    return () => {
      cancelled = true;
    };
  }, [firstId, secondId]);

  if (list.length < 2) {
    return (
      <div className="results-empty">
        <h2>{t("compare.none_title")}</h2>
        <p>{t("compare.none_body")}</p>
      </div>
    );
  }

  const name = (id: string) => {
    const at = results.findIndex((r) => r.result_id === id);
    const result = results[at];
    if (!result) return "";
    const variant = variants.length > 1 ? variants.find((v) => v.id === resultVariants[id])?.name : undefined;
    return `${KIND_NAME[result.kind]} ${results.length - at}${variant ? `, ${variant}` : ""}`;
  };
  const picker = (label: string, value: string, onChange: (id: string) => void) => (
    <label className="setting">
      <span>{label}</span>
      <select value={value} onChange={(e) => onChange(e.target.value)}>
        <option value="">{t("compare.choose")}</option>
        {list.map((r) => (
          <option key={r.result_id} value={r.result_id}>
            {name(r.result_id)}
          </option>
        ))}
      </select>
    </label>
  );

  const shown = answer?.key === `${firstId}:${secondId}` ? answer : null;
  const sections = [...new Set((shown?.rows ?? []).map((r) => r.section))];

  return (
    <article className="summary">
      <header className="summary-head">
        <h1 className="report-title">{t("compare.title")}</h1>
        <p className="quiet">{t("compare.body")}</p>
        <div className="compare-pick">
          {picker(t("compare.first"), firstId, setFirstId)}
          {picker(t("compare.second"), secondId, setSecondId)}
        </div>
      </header>
      {firstId !== "" && firstId === secondId && <p className="problem">{t("compare.same")}</p>}
      {shown && !shown.rows && <p className="problem">{t("compare.failed")}</p>}
      {sections.map((section) => (
        <section key={section} className="summary-block">
          <h2>{t(`compare.section.${section}`)}</h2>
          <table className="report">
            <thead>
              <tr>
                <th scope="col" />
                <th scope="col">{name(firstId)}</th>
                <th scope="col">{name(secondId)}</th>
                <th scope="col">{t("compare.difference")}</th>
              </tr>
            </thead>
            <tbody>
              {shown?.rows
                ?.filter((r) => r.section === section)
                .map((r) => (
                  <tr key={r.key}>
                    <th scope="row">{r.key}</th>
                    <td>{show(r.first)}</td>
                    <td>{show(r.second)}</td>
                    <td className={r.large ? "diff-large" : undefined}>
                      {show(r.difference)}
                      {r.large && <span> {t("compare.large")}</span>}
                    </td>
                  </tr>
                ))}
            </tbody>
          </table>
        </section>
      ))}
    </article>
  );
}
