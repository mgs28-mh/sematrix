// Results: a report navigator on the left, one table set like a journal table in the middle,
// and the facts needed to reproduce the run on the right.
import type { TFunction } from "i18next";
import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import type { AnalysisResult, Cell, InterpretFinding, JobKind } from "../../shared/rpc-types";
import { IconCheck, IconCopy, IconDownload } from "../components/Icons";
import { BootstrapIntervalChart, SimpleSlopeChart } from "../components/ResultCharts";
import { formatNumber } from "../lib/format";
import { toSeminrCode } from "../lib/seminrCode";
import { groupTables, toDisplay, toTsv } from "../lib/tables";
import { useStore } from "../store";

const KIND_NAME: Record<JobKind, string> = {
  "pls.run": "PLS Algorithm",
  "pls.bootstrap": "Bootstrapping",
  "pls.predict": "PLSpredict",
  "pls.plsc": "PLSc Algorithm",
  "pls.plsc_bootstrap": "PLSc Bootstrapping",
  "pls.mga": "MGA & MICOM",
  "pls.redundancy": "Redundancy Analysis",
  "pls.cvpat": "CVPAT",
  "cb.run": "CB-SEM (lavaan)",
  "cb.invariance": "CB Invariance",
  "data.describe": "Descriptives",
};

/** Time of a run in the app language (00.50 in Indonesian), not the system locale. */
function clock(time: number | undefined, language: string): string {
  if (!time) return "";
  const locale = language === "en" ? "en-GB" : "id-ID";
  return new Date(time).toLocaleTimeString(locale, { hour: "2-digit", minute: "2-digit" });
}

/** Engine internals that do not change any number; kept in the Result, not shown. */
const HIDDEN_SETTINGS = new Set(["max_chunks", "first_chunk"]);

/** Rules that describe a result (effect size, significance): a low value is not a failure. */
function markFor(finding: InterpretFinding | undefined): { symbol: string; tone: string } | null {
  if (!finding) return null;
  if (finding.status === "pass") return { symbol: "✓", tone: "pass" };
  if (finding.descriptive) return { symbol: "–", tone: "neutral" };
  return finding.status === "warn" ? { symbol: "⚠", tone: "warn" } : { symbol: "✗", tone: "fail" };
}

/**
 * The findings behind the ✓/⚠/✗ marks, as a list under the table: what was checked, against
 * which threshold, from which source. Read from interpret.evaluate; nothing is computed here.
 */
function CriteriaChecks({ findings }: { findings: InterpretFinding[] }) {
  const { t } = useTranslation();
  if (findings.length === 0) return null;
  const verdict = (f: InterpretFinding) =>
    f.status === "pass"
      ? t("results.verdict_pass")
      : f.descriptive
        ? t("results.verdict_descriptive")
        : f.status === "warn"
          ? t("results.verdict_warn")
          : t("results.verdict_fail");
  return (
    <section className="checks">
      <h2>{t("results.checks_title")}</h2>
      <p className="quiet">{t("results.checks_body")}</p>
      <table className="checks-table">
        <thead>
          <tr>
            <th scope="col">{t("results.checks_item")}</th>
            <th scope="col">{t("results.checks_value")}</th>
            <th scope="col">{t("results.checks_verdict")}</th>
            <th scope="col">{t("results.checks_rule")}</th>
            <th scope="col">{t("results.checks_source")}</th>
          </tr>
        </thead>
        <tbody>
          {findings.map((f) => {
            const mark = markFor(f);
            return (
              <tr key={`${f.rule_id}:${f.row}:${f.col}`}>
                <th scope="row">
                  {f.key}
                  <span className="quiet">, {f.column}</span>
                </th>
                <td className="num">{formatNumber(f.value)}</td>
                <td className={`verdict-cell ${mark?.tone ?? ""}`}>
                  <span aria-hidden="true">{mark?.symbol}</span> {verdict(f)}
                </td>
                <td>{f.threshold}</td>
                <td className="quiet">{f.source}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </section>
  );
}

function settingValue(t: TFunction, value: unknown): string {
  const text = String(value);
  return t(`results.setting_value.${text}`, { defaultValue: text });
}

function RunFacts({ result }: { result: AnalysisResult }) {
  const { t } = useTranslation();
  const rec = useStore((s) => s.recommendations[result.result_id]);
  const loadRecommendations = useStore((s) => s.loadRecommendations);
  const [whatIfBusy, setWhatIfBusy] = useState(false);
  const info = result.run_info as { nboot?: number };
  const packages = Object.entries(result.r_packages).filter(([name]) =>
    ["seminr", "cSEM", "lavaan"].includes(name),
  );
  return (
    <aside className="rail right">
      <section className="rail-block">
        <h2>{t("results.info")}</h2>
        <dl className="facts">
          <dt>{t("results.n")}</dt>
          <dd>{result.n}</dd>
          {result.cells_replaced ? (
            <>
              <dt>{t("results.replaced")}</dt>
              <dd>{result.cells_replaced}</dd>
            </>
          ) : null}
          <dt>{t("results.iterations")}</dt>
          <dd>{result.iterations}</dd>
          <dt>{t("results.converged")}</dt>
          <dd className={result.converged ? "" : "problem"}>
            {result.converged ? t("results.yes") : t("results.no")}
          </dd>
          {info.nboot !== undefined && (
            <>
              <dt>{t("results.subsamples")}</dt>
              <dd>{info.nboot}</dd>
            </>
          )}
          {result.seed !== null && (
            <>
              <dt>{t("results.seed")}</dt>
              <dd>{result.seed}</dd>
            </>
          )}
        </dl>
      </section>
      <section className="rail-block">
        <h2>{t("results.settings")}</h2>
        <dl className="facts">
          {Object.entries(result.settings)
            .filter(([key]) => !HIDDEN_SETTINGS.has(key))
            .map(([key, value]) => (
              <div key={key} className="fact-row">
                <dt>{t(`results.setting.${key}`, { defaultValue: key })}</dt>
                <dd>{settingValue(t, value)}</dd>
              </div>
            ))}
        </dl>
      </section>
      <section className="rail-block">
        <h2>{t("results.versions")}</h2>
        <dl className="facts">
          <dt>SEMora</dt>
          <dd>{result.app_version}</dd>
          <dt>R</dt>
          <dd>{result.r_version}</dd>
          {packages.map(([name, version]) => (
            <div key={name} className="fact-row">
              <dt>{name}</dt>
              <dd>{version}</dd>
            </div>
          ))}
        </dl>
      </section>
      {rec && (result.kind === "pls.run" || result.kind === "pls.plsc") && (
        <section className="rail-block">
          <h2>{t("results.recommendations")}</h2>
          {rec.sample_size && !rec.sample_size.adequate && (
            <p className="muted problem">
              {t("results.rec_small_sample", {
                n: rec.sample_size.n,
                req: rec.sample_size.min_n_required,
                path: rec.sample_size.min_path.toFixed(3),
              })}
            </p>
          )}
          {rec.discriminant.map((d) => (
            <p key={`${d.construct_a}-${d.construct_b}`} className="muted">
              {t("results.rec_htmt", {
                a: d.construct_a,
                b: d.construct_b,
                val: d.htmt.toFixed(3),
                ind: d.top_indicator ?? "-",
                cross: d.top_cross_loading !== null ? d.top_cross_loading.toFixed(3) : "-",
              })}
            </p>
          ))}
          {rec.what_if.map((w) => (
            <p key={`${w.construct}-${w.indicator}`} className="muted">
              {t("results.rec_what_if_row", {
                ind: w.indicator,
                con: w.construct,
                ave0: w.ave_before !== null ? w.ave_before.toFixed(3) : "-",
                ave1: w.ave_after !== null ? w.ave_after.toFixed(3) : "-",
                rho0: w.rho_c_before !== null ? w.rho_c_before.toFixed(3) : "-",
                rho1: w.rho_c_after !== null ? w.rho_c_after.toFixed(3) : "-",
              })}
            </p>
          ))}
          <button
            type="button"
            className="btn-secondary"
            disabled={whatIfBusy}
            onClick={() => {
              setWhatIfBusy(true);
              void loadRecommendations(result.result_id, true).finally(() => setWhatIfBusy(false));
            }}
          >
            {whatIfBusy ? "..." : t("results.rec_what_if_btn")}
          </button>
        </section>
      )}
    </aside>
  );
}

function matrixCellStyle(
  raw: Cell | undefined,
  rowLabel: string,
  colHeader: string,
): React.CSSProperties | undefined {
  if (typeof raw !== "number" || !Number.isFinite(raw)) return undefined;
  if (rowLabel === colHeader) return undefined;
  const strength = Math.min(0.28, Math.abs(raw) * 0.28);
  if (strength < 0.02) return undefined;
  return {
    backgroundColor:
      raw < 0 ? `rgba(163, 38, 45, ${strength.toFixed(3)})` : `rgba(14, 107, 95, ${strength.toFixed(3)})`,
  };
}

const INFO_KEY = "semora.results.info";

/** The run facts rail starts closed on narrow windows, so the table keeps its columns. */
function initialInfoOpen(): boolean {
  try {
    const saved = localStorage.getItem(INFO_KEY);
    if (saved !== null) return saved === "1";
  } catch {
    // storage unavailable: fall back to the window width
  }
  return window.innerWidth >= 1500;
}

export function ResultView() {
  const { t, i18n } = useTranslation();
  const [infoOpen, setInfoOpen] = useState(initialInfoOpen);
  const toggleInfo = () => {
    setInfoOpen((open) => {
      try {
        localStorage.setItem(INFO_KEY, open ? "0" : "1");
      } catch {
        // ignore
      }
      return !open;
    });
  };
  const results = useStore((s) => s.results);
  const variants = useStore((s) => s.variants);
  const resultVariants = useStore((s) => s.resultVariants);
  const times = useStore((s) => s.resultTimes);
  const activeId = useStore((s) => s.activeResultId);
  const interpretations = useStore((s) => s.interpretations);
  const evaluateResult = useStore((s) => s.evaluateResult);
  const constructs = useStore((s) => s.constructs);
  const paths = useStore((s) => s.paths);
  const moderations = useStore((s) => s.moderations);
  const exportXlsx = useStore((s) => s.exportXlsx);
  const select = useStore((s) => s.selectResult);
  const setView = useStore((s) => s.setView);
  const result = results.find((r) => r.result_id === activeId) ?? null;
  const groups = useMemo(() => (result ? groupTables(result) : []), [result]);
  const [selectedTable, setSelectedTable] = useState<string | null>(null);
  const [showRCode, setShowRCode] = useState(false);
  // "Asal angka" in Chapter IV opens a cell: its table wins until the user picks another one.
  const traceTarget = useStore((s) => s.traceTarget);
  const clearTrace = useStore((s) => s.clearTrace);
  const traced =
    traceTarget && result && traceTarget.result_id === result.result_id && traceTarget.table in result.tables
      ? traceTarget
      : null;
  const tableName = traced
    ? traced.table
    : selectedTable && result && selectedTable in result.tables
      ? selectedTable
      : (groups[0]?.tables[0] ?? null);
  const setTableName = (name: string) => {
    clearTrace();
    setSelectedTable(name);
  };
  const [copied, setCopied] = useState(false);
  const [heatmap, setHeatmap] = useState(true);

  useEffect(() => {
    if (result && !interpretations[result.result_id]) {
      void evaluateResult(result.result_id);
    }
  }, [result, interpretations, evaluateResult]);

  // Hooks stay above the early return below (rules of hooks).
  const interp = result ? interpretations[result.result_id] : undefined;
  const findingsMap = useMemo(() => {
    const map = new Map<string, InterpretFinding>();
    if (!interp || !tableName) return map;
    for (const f of interp.tables[tableName] ?? []) {
      map.set(`${f.row}:${f.col}`, f);
    }
    return map;
  }, [interp, tableName]);

  if (!result) {
    return (
      <div className="results-empty">
        <h2>{t("results.none_title")}</h2>
        <p>{t("results.none_body")}</p>
        <button className="primary-soft" onClick={() => setView("model")}>
          {t("results.to_model")}
        </button>
      </div>
    );
  }

  const table = tableName ? result.tables[tableName] : undefined;
  const display = table ? toDisplay(table, result.settings) : null;
  const pColIndex = display ? display.headers.indexOf("P values") : -1;
  const alpha = typeof result.settings.alpha === "number" ? result.settings.alpha : 0.05;
  const keyOffset =
    table && display && table.kind === "list" ? table.columns.length - display.headers.length : 0;

  async function copy() {
    if (!display) return;
    try {
      await navigator.clipboard.writeText(toTsv(display));
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      setCopied(false);
    }
  }

  return (
    <div className="results">
      <aside className="rail left">
        <section className="rail-block">
          <label className="field">
            <span>{t("results.pick")}</span>
            <select value={result.result_id} onChange={(e) => select(e.target.value)}>
              {results.map((r, i) => (
                <option key={r.result_id} value={r.result_id}>
                  {KIND_NAME[r.kind]} {results.length - i}, {clock(times[r.result_id], i18n.language)}
                  {variants.length > 1 &&
                    `, ${variants.find((v) => v.id === resultVariants[r.result_id])?.name ?? t("variants.removed")}`}
                </option>
              ))}
            </select>
          </label>
        </section>
        <nav className="rail-block fill report-nav" aria-label={t("results.tables")}>
          {groups.map((group) => (
            <div key={group.group}>
              <h2>{group.group}</h2>
              <ul>
                {group.tables.map((name) => (
                  <li key={name}>
                    <button
                      className={name === tableName ? "bare current" : "bare"}
                      aria-current={name === tableName ? "page" : undefined}
                      onClick={() => setTableName(name)}
                    >
                      {result.tables[name]?.meta.title}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </nav>
      </aside>

      <section className="sheet">
        {table && display && (
          <article>
            <header className="sheet-head">
              <div>
                <h1 className="report-title">
                  {table.meta.title}{" "}
                  <span
                    className={
                      table.meta.status === "verified_smartpls"
                        ? "status-chip verified"
                        : "status-chip r-only"
                    }
                    title={
                      table.meta.status_note || t(`results.status_hint.${table.meta.status ?? "r_only"}`)
                    }
                  >
                    {t(`results.status.${table.meta.status ?? "r_only"}`)}
                  </span>
                </h1>
                <p className="quiet">
                  {KIND_NAME[result.kind]}, {t("results.source")}{" "}
                  {table.meta.source === "semora" ? "SEMora" : table.meta.source}
                </p>
              </div>
              <div className="sheet-actions">
                {table.kind === "matrix" && (
                  <label className="check">
                    <input type="checkbox" checked={heatmap} onChange={(e) => setHeatmap(e.target.checked)} />
                    {t("results.heatmap")}
                  </label>
                )}
                <button className="btn-icon" onClick={() => void copy()}>
                  {copied ? <IconCheck /> : <IconCopy />}
                  <span>{copied ? t("results.copied") : t("results.copy")}</span>
                </button>
                <button className="btn-icon" onClick={() => void exportXlsx()}>
                  <IconDownload />
                  <span>{t("results.export_xlsx")}</span>
                </button>
                <button
                  className={infoOpen ? "btn-icon active" : "btn-icon"}
                  aria-pressed={infoOpen}
                  title={t("results.info_toggle")}
                  onClick={toggleInfo}
                >
                  <span>{t("results.info")}</span>
                </button>
              </div>
            </header>
            <div className="sheet-scroll">
              <table className="report">
                <thead>
                  <tr>
                    <th scope="col" />
                    {display.headers.map((header, i) => (
                      <th scope="col" key={`${header}-${i}`}>
                        {header}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {display.rows.map((row, i) => (
                    <tr key={`${row.label}-${i}`}>
                      <th scope="row">{row.label}</th>
                      {row.cells.map((cell, j) => {
                        const isMatrixHeat = table.kind === "matrix" && heatmap;
                        const style = isMatrixHeat
                          ? matrixCellStyle(table.data[i]?.[j], row.label, display.headers[j] ?? "")
                          : undefined;
                        let cellClass: string | undefined;
                        if (j === pColIndex && cell !== "") {
                          const pVal = Number(cell);
                          if (Number.isFinite(pVal)) cellClass = pVal < alpha ? "p-sig" : "p-ns";
                        }
                        const finding = findingsMap.get(`${i}:${j + keyOffset}`);
                        const mark = markFor(finding);
                        const isTraced = traced !== null && traced.row === i && traced.col === j + keyOffset;
                        return (
                          <td
                            key={j}
                            style={style}
                            className={isTraced ? `${cellClass ?? ""} traced`.trim() : cellClass}
                            aria-current={isTraced ? "true" : undefined}
                          >
                            <span>{cell}</span>
                            {mark && finding && (
                              <span
                                className={`eval-mark ${mark.tone}`}
                                title={(() => {
                                  const hintText = finding.hint
                                    ? t(`interpret.hints.${finding.hint}`, { defaultValue: "" })
                                    : "";
                                  return hintText
                                    ? `${hintText}: ${finding.threshold} (${finding.source})`
                                    : `${finding.threshold} (${finding.source})`;
                                })()}
                              >
                                {mark.symbol}
                              </span>
                            )}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {tableName === "moderation_slopes" && <SimpleSlopeChart table={table} />}
            {tableName === "path_coefficients" && table.columns.includes("ci_lo") && (
              <BootstrapIntervalChart table={table} />
            )}
            <CriteriaChecks findings={(tableName && interp?.tables[tableName]) || []} />
            <section className="next-step">
              <h2>{t("results.next_title")}</h2>
              <button type="button" className="btn-secondary" onClick={() => setView("narrative")}>
                {t("results.to_narrative")}
              </button>
            </section>
            <details
              className="r-code-box"
              open={showRCode}
              onToggle={(e) => setShowRCode((e.currentTarget as HTMLDetailsElement).open)}
            >
              <summary>{t("results.r_code")}</summary>
              <pre className="r-code-pre">
                <code>{toSeminrCode(constructs, paths, moderations)}</code>
              </pre>
            </details>
          </article>
        )}
      </section>

      {infoOpen && <RunFacts result={result} />}
    </div>
  );
}
