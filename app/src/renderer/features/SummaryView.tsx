// The first page of Results answers "does my model pass?" (docs/19 section 3.3). Every mark
// opens the table cell it came from.
import { useEffect, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { useCurrentResults } from "../hooks";
import { formatNumber } from "../lib/format";
import { CRITERIA, type Issue, buildScorecard } from "../lib/scorecard";
import { useStore } from "../store";

const SYMBOL = { pass: "✓", warn: "⚠", fail: "✗" } as const;

export function SummaryView() {
  const { t } = useTranslation();
  const results = useCurrentResults();
  const interpretations = useStore((s) => s.interpretations);
  const evaluateResult = useStore((s) => s.evaluateResult);
  const showSource = useStore((s) => s.showSource);
  const setView = useStore((s) => s.setView);

  useEffect(() => {
    for (const r of results) if (!interpretations[r.result_id]) void evaluateResult(r.result_id);
  }, [results, interpretations, evaluateResult]);

  const card = useMemo(() => buildScorecard(results, interpretations), [results, interpretations]);

  if (results.length === 0) {
    return (
      <div className="results-empty">
        <h2>{t("results.stale_title")}</h2>
        <p>{t("summary.none")}</p>
        <button className="primary-soft" onClick={() => setView("model")}>
          {t("results.to_model")}
        </button>
      </div>
    );
  }

  const open = (issue: Issue) =>
    showSource({
      start: 0,
      end: 0,
      result_id: issue.resultId,
      table: issue.table,
      row: issue.row,
      col: issue.col,
    });
  const titleOf = (issue: Issue) =>
    results.find((r) => r.result_id === issue.resultId)?.tables[issue.table]?.meta.title ?? issue.table;

  const checked = card.counts.pass + card.counts.warn + card.counts.fail;
  const loading = results.some((r) => !interpretations[r.result_id]);
  const hasBootstrap = results.some((r) => r.kind === "pls.bootstrap" || r.kind === "pls.plsc_bootstrap");
  const hasPls = results.some((r) => r.kind === "pls.run" || r.kind === "pls.plsc");
  const families = [...new Set(card.rows.map((r) => r.family))];
  const verdict = card.counts.fail > 0 ? "fail" : card.counts.warn > 0 ? "warn" : "pass";

  return (
    <article className="summary">
      <header className="summary-head">
        <h1 className="report-title">{t("summary.title")}</h1>
        {loading ? (
          <p className="quiet" role="status">
            {t("summary.loading")}
          </p>
        ) : checked === 0 ? (
          <p>{t("summary.no_criteria")}</p>
        ) : (
          <p className={`summary-verdict ${verdict}`}>
            <span aria-hidden="true">{SYMBOL[verdict]}</span>{" "}
            {t(`summary.verdict_${verdict}`, {
              fail: card.counts.fail,
              warn: card.counts.warn,
              total: checked,
            })}
          </p>
        )}
        <p className="quiet">{t("summary.scope")}</p>
        {hasPls && !hasBootstrap && <p className="quiet">{t("summary.need_bootstrap")}</p>}
      </header>

      {families.map((family) => {
        const rows = card.rows.filter((r) => r.family === family);
        const columns = CRITERIA.filter((c) => rows.some((r) => r.cells[c]));
        return (
          <section key={family} className="summary-block">
            <h2>{t(`summary.family_${family}`)}</h2>
            <table className="report score">
              <thead>
                <tr>
                  <th scope="col">{t("summary.construct")}</th>
                  {columns.map((c) => (
                    <th key={c} scope="col" title={t(`summary.criterion_hint.${c}`)}>
                      {t(
                        family === "cb" && c === "rho_c" ? "summary.criterion.cr" : `summary.criterion.${c}`,
                      )}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.construct}>
                    <th scope="row">
                      {row.construct} <span className="quiet">{t(`model.mode.${row.mode}`)}</span>
                    </th>
                    {columns.map((c) => {
                      const cell = row.cells[c];
                      if (!cell) {
                        return (
                          <td key={c} className="score-na">
                            {t("summary.not_applicable")}
                          </td>
                        );
                      }
                      const value = formatNumber(cell.finding.value);
                      return (
                        <td key={c}>
                          <button
                            type="button"
                            className={`bare score-cell ${cell.status}`}
                            aria-label={t("summary.open_cell", {
                              construct: row.construct,
                              criterion: t(`summary.criterion.${c}`),
                              value,
                              verdict: t(`results.verdict_${cell.status}`),
                            })}
                            onClick={() => open(cell)}
                          >
                            {value} <span aria-hidden="true">{SYMBOL[cell.status]}</span>
                          </button>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="quiet">{t("summary.worst_value")}</p>
          </section>
        );
      })}

      {card.issues.length > 0 && (
        <section className="summary-block">
          <h2>{t("summary.issues", { count: card.issues.length })}</h2>
          <ul className="issue-list">
            {card.issues.map((issue) => (
              <li key={`${issue.resultId}:${issue.table}:${issue.finding.rule_id}:${issue.row}:${issue.col}`}>
                <button type="button" className="bare issue" onClick={() => open(issue)}>
                  <span className={`verdict-cell ${issue.status}`}>
                    <span aria-hidden="true">{SYMBOL[issue.status]}</span>{" "}
                    {t(`results.verdict_${issue.status}`)}
                  </span>
                  <strong>{issue.finding.key}</strong>
                  <span>
                    {formatNumber(issue.finding.value)} ({issue.finding.threshold})
                  </span>
                  <span className="quiet">{titleOf(issue)}</span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="next-step">
        <h2>{t("results.next_title")}</h2>
        <button type="button" className="btn-secondary" onClick={() => setView("narrative")}>
          {t("results.to_narrative")}
        </button>
      </section>
    </article>
  );
}
