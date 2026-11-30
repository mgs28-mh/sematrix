// Results: a report navigator on the left, one table set like a journal table in the middle,
// and the facts needed to reproduce the run on the right.
import type { TFunction } from "i18next";
import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import type { AnalysisResult, Cell, ContextMenuItem, InterpretFinding } from "../../shared/rpc-types";
import { IconCheck, IconCopy, IconDownload } from "../components/Icons";
import { Splitter, usePersistedSize } from "../components/Splitter";
import { BootstrapIntervalChart, SimpleSlopeChart } from "../components/ResultCharts";
import { IntervalBar } from "../components/IntervalBar";
import { chartFor, intervalScale } from "../lib/charts";
import { formatNumber } from "../lib/format";
import { isCurrent } from "../lib/currency";
import { KIND_NAME } from "../lib/kinds";
import { groupTables, toDisplay, toTsv } from "../lib/tables";
import { useStore } from "../store";
import { CompareView } from "./CompareView";
import { RCode } from "./RCode";
import { SummaryView } from "./SummaryView";
import { termOfTable } from "../lib/glossary";

/** Time of a run in the app language (00.50 in Indonesian), not the system locale. */
function clock(time: string | undefined, language: string): string {
  if (!time) return "";
  const locale = language === "en" ? "en-GB" : "id-ID";
  return new Date(time).toLocaleTimeString(locale, { hour: "2-digit", minute: "2-digit" });
}

/** The R package behind a table that our R worker derives from a package's output. */
function engineOf(kind: AnalysisResult["kind"]): string {
  if (kind === "data.describe") return "psych";
  if (kind.startsWith("cb.")) return "lavaan";
  return kind === "pls.run" || kind === "pls.bootstrap" || kind === "pls.predict" ? "seminr" : "cSEM";
}

/** Engine internals that do not change any number; kept in the Result, not shown. */
const HIDDEN_SETTINGS = new Set(["max_chunks", "first_chunk"]);

/** Rules that describe a result (effect size, significance): a low value is not a failure. */
function markFor(finding: InterpretFinding | undefined): { symbol: string; tone: string } | null {
  if (!finding) return null;
  // A descriptive rule describes a size or a significance; it has no pass or fail to mark.
  if (finding.descriptive) return null;
  if (finding.status === "pass") return { symbol: "✓", tone: "pass" };
  return finding.status === "warn" ? { symbol: "⚠", tone: "warn" } : { symbol: "✗", tone: "fail" };
}

/**
 * The findings behind the ✓/⚠/✗ marks, as a list under the table: what was checked, against
 * which threshold, from which source. Read from interpret.evaluate; nothing is computed here.
 */
function CriteriaChecks({ findings }: { findings: InterpretFinding[] }) {
  const { t } = useTranslation();
  if (findings.length === 0) return null;
  const verdict = (f: InterpretFinding) => {
    if (f.rule_id === "pls.path_p")
      return t(f.status === "pass" ? "results.significant" : "results.not_significant");
    if (f.descriptive) return t("results.verdict_descriptive");
    return t(`results.verdict_${f.status}`);
  };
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
          {result.iterations != null && (
            <>
              <dt>{t("results.iterations")}</dt>
              <dd>{result.iterations}</dd>
            </>
          )}
          {/* Descriptives estimate nothing: "did not converge" would be a false alarm. */}
          {result.converged != null && (
            <>
              <dt>{t("results.converged")}</dt>
              <dd className={result.converged ? "" : "problem"}>
                {result.converged ? t("results.yes") : t("results.no")}
              </dd>
            </>
          )}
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
          <dt>SEMatrix</dt>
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
                req2: rec.sample_size.min_n_required_two_tailed,
                path: formatNumber(rec.sample_size.min_path),
              })}
            </p>
          )}
          {rec.discriminant.map((d) => (
            <p key={`${d.construct_a}-${d.construct_b}`} className="muted">
              {t("results.rec_htmt", {
                a: d.construct_a,
                b: d.construct_b,
                val: formatNumber(d.htmt),
                ind: d.top_indicator ?? "-",
                cross: d.top_cross_loading !== null ? formatNumber(d.top_cross_loading) : "-",
              })}
            </p>
          ))}
          {rec.what_if.map((w) => (
            <p key={`${w.construct}-${w.indicator}`} className="muted">
              {t("results.rec_what_if_row", {
                ind: w.indicator,
                con: w.construct,
                ave0: w.ave_before !== null ? formatNumber(w.ave_before) : "-",
                ave1: w.ave_after !== null ? formatNumber(w.ave_after) : "-",
                rho0: w.rho_c_before !== null ? formatNumber(w.rho_c_before) : "-",
                rho1: w.rho_c_after !== null ? formatNumber(w.rho_c_after) : "-",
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

/**
 * Matrix shading. A table with criteria is shaded by the verdict (a high HTMT is bad, not green);
 * one without only shows magnitude, in graphite, which carries no verdict.
 */
function matrixShade(
  raw: Cell | undefined,
  rowLabel: string,
  colHeader: string,
  finding: InterpretFinding | undefined,
  hasCriteria: boolean,
): { className?: string; style?: React.CSSProperties } {
  if (typeof raw !== "number" || !Number.isFinite(raw) || rowLabel === colHeader) return {};
  if (finding && !finding.descriptive) return { className: `shade-${finding.status}` };
  if (hasCriteria) return {};
  const percent = Math.round(Math.min(1, Math.abs(raw)) * 22);
  return { style: { backgroundColor: `color-mix(in srgb, var(--graphite) ${percent}%, transparent)` } };
}

const INFO_KEY = "sematrix.results.info";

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

/** A table title that explains itself: the glossary meaning of its term on hover (W5.7). */
function TableTitle({ name, title }: { name: string; title: string }) {
  const { t } = useTranslation();
  const term = termOfTable(name);
  if (!term) return <>{title}</>;
  const meaning = `${t(`glossary.items.${term}.term`)}: ${t(`glossary.items.${term}.meaning`)}`;
  return (
    <span className="has-term" title={meaning}>
      {title}
    </span>
  );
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
  const dataset = useStore((s) => s.dataset);
  const hypotheses = useStore((s) => s.hypotheses);
  const activeId = useStore((s) => s.activeResultId);
  const interpretations = useStore((s) => s.interpretations);
  const evaluateResult = useStore((s) => s.evaluateResult);
  const constructs = useStore((s) => s.constructs);
  const modelIndicators = useMemo(() => new Set(constructs.flatMap((c) => c.indicators)), [constructs]);
  const paths = useStore((s) => s.paths);
  const demographics = useStore((s) => s.demographics);
  const covariances = useStore((s) => s.covariances);
  const addCovariance = useStore((s) => s.addCovariance);
  const moderations = useStore((s) => s.moderations);
  const exportXlsx = useStore((s) => s.exportXlsx);
  const columnRoles = useStore((s) => s.columnRoles);
  const activeVariant = useStore((s) => s.activeVariant);
  const select = useStore((s) => s.selectResult);
  const setView = useStore((s) => s.setView);
  const result = results.find((r) => r.result_id === activeId) ?? null;
  const groups = useMemo(() => (result ? groupTables(result) : []), [result]);
  const [selectedTable, setSelectedTable] = useState<string | null>(null);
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
  const page = useStore((s) => s.resultsPage);
  const setPage = useStore((s) => s.setResultsPage);
  const [leftWidth, setLeftWidth] = usePersistedSize("sematrix-results-left-w", 244, 180, 380);
  const [rightWidth, setRightWidth] = usePersistedSize("sematrix-results-right-w", 276, 220, 420);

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

  const open = {
    dataset,
    constructs,
    paths,
    covariances,
    moderations,
    hypotheses,
    demographics,
    columnRoles,
    variants,
    activeVariant,
  };
  const stale = !isCurrent(result, open);
  const table = tableName ? result.tables[tableName] : undefined;
  const display = table ? toDisplay(table, result.settings) : null;
  const chart = table && tableName ? chartFor(tableName, table.columns) : null;
  const intervals = table?.kind === "list" ? intervalScale(table) : null;
  const isMiTable = tableName === "cb_mi" && table?.kind === "list";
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

  async function openCellMenu(
    event: React.MouseEvent,
    cellText: string,
    rowLabel: string,
    rowCells: string[],
  ) {
    event.preventDefault();
    const items: ContextMenuItem[] = [
      { id: "copy-cell", label: t("context.copy_cell") },
      { id: "copy-row", label: t("context.copy_row") },
      { type: "separator" },
      { id: "copy-table", label: t("context.copy_table") },
    ];
    const picked = await window.sematrix.showContextMenu(items);
    if (picked === "copy-cell") {
      await navigator.clipboard.writeText(cellText);
    } else if (picked === "copy-row") {
      await navigator.clipboard.writeText([rowLabel, ...rowCells].join("\t"));
    } else if (picked === "copy-table") {
      await copy();
    }
  }

  return (
    <div
      className="results"
      style={
        {
          "--left-rail-w": `${leftWidth}px`,
          "--right-rail-w": `${rightWidth}px`,
        } as React.CSSProperties
      }
    >
      <aside className="rail left">
        <nav className="rail-block report-nav results-pages" aria-label={t("results.pages")}>
          {(["summary", "compare"] as const).map((name) => (
            <button
              key={name}
              className={page === name ? "bare current" : "bare"}
              aria-current={page === name ? "page" : undefined}
              onClick={() => setPage(name)}
            >
              {t(`results.page_${name}`)}
            </button>
          ))}
        </nav>
        <section className="rail-block">
          <label className="field">
            <span>{t("results.pick")}</span>
            <select value={result.result_id} onChange={(e) => select(e.target.value)}>
              {results.map((r, i) => (
                <option key={r.result_id} value={r.result_id}>
                  {KIND_NAME[r.kind]} {results.length - i}
                  {r.created_at && `, ${clock(r.created_at, i18n.language)}`}
                  {!isCurrent(r, open) && ` (${t("results.stale_tag")})`}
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
                      className={page === "tables" && name === tableName ? "bare current" : "bare"}
                      aria-current={page === "tables" && name === tableName ? "page" : undefined}
                      onClick={() => {
                        setPage("tables");
                        setTableName(name);
                      }}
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
      <Splitter
        side="left"
        size={leftWidth}
        min={180}
        max={380}
        setSize={setLeftWidth}
        label={t("app.resize_left")}
      />

      {page === "summary" && (
        <section className="sheet">
          <SummaryView />
        </section>
      )}
      {page === "compare" && (
        <section className="sheet">
          <CompareView />
        </section>
      )}
      <section className="sheet" hidden={page !== "tables"}>
        {stale && (
          <p className="stale-note" role="status">
            {t("results.stale_banner")}
          </p>
        )}
        {result.warnings.length > 0 && (
          <section className="run-warnings" role="status">
            <h2>{t("results.warnings_title", { count: result.warnings.length })}</h2>
            <ul>
              {result.warnings.map((warning, i) => {
                const raw = String(warning.params?.message ?? "");
                const text = t(`warnings.${warning.code}`, { defaultValue: "" });
                return (
                  <li key={i} title={raw}>
                    {text || raw}
                  </li>
                );
              })}
            </ul>
          </section>
        )}
        {table && display && (
          <article>
            <header className="sheet-head">
              <div>
                <h1 className="report-title">
                  <TableTitle name={tableName ?? ""} title={table.meta.title} />{" "}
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
                  {table.meta.source === "sematrix"
                    ? t("results.source_sematrix", { engine: engineOf(result.kind) })
                    : table.meta.source}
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
                    {isMiTable && <th scope="col">{t("results.mi_action")}</th>}
                  </tr>
                </thead>
                <tbody>
                  {display.rows.map((row, i) => {
                    const rawRow = table.data[i];
                    const lhs = typeof rawRow?.[0] === "string" ? rawRow[0] : "";
                    const op = typeof rawRow?.[1] === "string" ? rawRow[1] : "";
                    const rhs = typeof rawRow?.[2] === "string" ? rawRow[2] : "";
                    const canFree =
                      isMiTable &&
                      op === "~~" &&
                      lhs !== rhs &&
                      modelIndicators.has(lhs) &&
                      modelIndicators.has(rhs);
                    const alreadyFreed =
                      canFree &&
                      covariances.some((c) => (c.a === lhs && c.b === rhs) || (c.a === rhs && c.b === lhs));
                    return (
                      <tr key={`${row.label}-${i}`}>
                        <th
                          scope="row"
                          onContextMenu={(e) => void openCellMenu(e, row.label, row.label, row.cells)}
                        >
                          {row.label}
                        </th>
                        {row.cells.map((cell, j) => {
                          const shade =
                            table.kind === "matrix" && heatmap
                              ? matrixShade(
                                  table.data[i]?.[j],
                                  row.label,
                                  display.headers[j] ?? "",
                                  findingsMap.get(`${i}:${j}`),
                                  findingsMap.size > 0,
                                )
                              : {};
                          const style = shade.style;
                          let cellClass: string | undefined = shade.className;
                          if (j === pColIndex && cell !== "") {
                            const pVal = Number(cell);
                            if (Number.isFinite(pVal)) cellClass = pVal < alpha ? "p-sig" : "p-ns";
                          }
                          const finding = findingsMap.get(`${i}:${j + keyOffset}`);
                          const mark = markFor(finding);
                          const isTraced =
                            traced !== null && traced.row === i && traced.col === j + keyOffset;
                          return (
                            <td
                              key={j}
                              style={style}
                              className={isTraced ? `${cellClass ?? ""} traced`.trim() : cellClass}
                              aria-current={isTraced ? "true" : undefined}
                              onContextMenu={(e) => void openCellMenu(e, cell, row.label, row.cells)}
                            >
                              <span>{cell}</span>
                              {intervals && j + keyOffset === intervals.column && (
                                <IntervalBar interval={intervals.rows[i] ?? null} />
                              )}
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
                        {isMiTable && (
                          <td>
                            {canFree ? (
                              <button
                                type="button"
                                className="btn-secondary"
                                disabled={alreadyFreed}
                                onClick={() => void addCovariance(lhs, rhs)}
                              >
                                {alreadyFreed ? t("results.mi_freed") : t("results.mi_free")}
                              </button>
                            ) : null}
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            {chart === "slopes" && <SimpleSlopeChart table={table} />}
            {chart === "intervals" && <BootstrapIntervalChart table={table} />}
            <CriteriaChecks findings={(tableName && interp?.tables[tableName]) || []} />
            <section className="next-step">
              <h2>{t("results.next_title")}</h2>
              <button type="button" className="btn-secondary" onClick={() => setView("narrative")}>
                {t("results.to_narrative")}
              </button>
            </section>
            <RCode resultId={result.result_id} />
          </article>
        )}
      </section>

      {infoOpen && page === "tables" && (
        <>
          <Splitter
            side="right"
            size={rightWidth}
            min={220}
            max={420}
            setSize={setRightWidth}
            label={t("app.resize_right")}
          />
          <RunFacts result={result} />
        </>
      )}
    </div>
  );
}
