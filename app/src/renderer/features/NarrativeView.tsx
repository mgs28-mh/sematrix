// Chapter IV: the draft as a manuscript page whose numbers lead back to their table cells
// (docs/19 §3), an edit mode, the evaluation summary, and DOCX and PDF export.
import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import type { AnalysisResult, NarrativeSpan } from "../../shared/rpc-types";
import { IconCheck, IconCopy, IconDownload } from "../components/Icons";
import { Splitter, usePersistedSize } from "../components/Splitter";
import { useCurrentResults } from "../hooks";
import { KIND_NAME } from "../lib/kinds";
import { buildScorecard } from "../lib/scorecard";
import { toDisplay } from "../lib/tables";
import { draftIsStale } from "../narrative";
import { useStore } from "../store";
import { DraftTables, DraftText } from "./DraftPage";

/** "Asal angka": the table, row and column a number was read from, and the run that made it. */
function SourcePanel({ span, results }: { span: NarrativeSpan; results: AnalysisResult[] }) {
  const { t } = useTranslation();
  const showSource = useStore((s) => s.showSource);
  const result = results.find((r) => r.result_id === span.result_id);
  const table = result?.tables[span.table];
  if (!result || !table) return <p className="quiet">{t("narrative.source_missing")}</p>;
  const display = toDisplay(table, result.settings);
  const keyCount = table.kind === "list" ? table.columns.length - display.headers.length : 0;
  const row = display.rows[span.row];
  const column = display.headers[span.col - keyCount] ?? "";
  const value = row?.cells[span.col - keyCount] ?? "";
  const { nboot, seed } = result.settings as { nboot?: number; seed?: number };
  return (
    <>
      <p className="source-value">{value}</p>
      <dl className="facts">
        <div className="fact-row">
          <dt>{t("narrative.source_table")}</dt>
          <dd>{table.meta.title}</dd>
        </div>
        <div className="fact-row">
          <dt>{t("narrative.source_row")}</dt>
          <dd>{row?.label ?? ""}</dd>
        </div>
        <div className="fact-row">
          <dt>{t("narrative.source_column")}</dt>
          <dd>{column}</dd>
        </div>
        <div className="fact-row">
          <dt>{t("narrative.source_run")}</dt>
          <dd>{KIND_NAME[result.kind]}</dd>
        </div>
        {nboot !== undefined && (
          <div className="fact-row">
            <dt>{t("results.subsamples")}</dt>
            <dd>{nboot}</dd>
          </div>
        )}
        {seed !== undefined && (
          <div className="fact-row">
            <dt>{t("results.seed")}</dt>
            <dd>{seed}</dd>
          </div>
        )}
      </dl>
      <button type="button" className="btn-secondary" onClick={() => showSource(span)}>
        {t("narrative.source_open")}
      </button>
    </>
  );
}

export function NarrativeView() {
  const { t, i18n } = useTranslation();
  // Chapter IV is written from the variant on the canvas only.
  const allResults = useStore((s) => s.results);
  const results = useCurrentResults();
  const edited = useStore((s) => s.narrativeEdited);
  const storedLang = useStore((s) => s.narrativeLang);
  const apaStrict = useStore((s) => s.narrativeApa);
  const previous = useStore((s) => s.narrativePrevious);
  const restoreNarrative = useStore((s) => s.restoreNarrative);
  const stale = useStore((s) =>
    draftIsStale(
      s,
      results.map((r) => r.result_id),
    ),
  );
  const interpretations = useStore((s) => s.interpretations);
  const evaluateResult = useStore((s) => s.evaluateResult);
  const narrativeText = useStore((s) => s.narrativeText);
  const spans = useStore((s) => s.narrativeSpans);
  const tables = useStore((s) => s.narrativeTables);
  const setNarrativeText = useStore((s) => s.setNarrativeText);
  const generateNarrative = useStore((s) => s.generateNarrative);
  const exportDocx = useStore((s) => s.exportDocx);
  const exportPdf = useStore((s) => s.exportPdf);
  const showSummary = useStore((s) => s.showSummary);
  const setView = useStore((s) => s.setView);
  const lang = narrativeText ? storedLang : i18n.language === "en" ? "en" : "id";
  const [copied, setCopied] = useState(false);
  const [mode, setMode] = useState<"read" | "edit">("read");
  const [rawPicked, setPicked] = useState<NarrativeSpan | null>(null);
  const [leftWidth, setLeftWidth] = usePersistedSize("sematrix-narrative-left-w", 244, 180, 380);
  const [rightWidth, setRightWidth] = usePersistedSize("sematrix-narrative-right-w", 276, 220, 420);
  // A new draft brings new spans; a pick from the old one no longer points anywhere.
  const picked = rawPicked && spans?.includes(rawPicked) ? rawPicked : null;

  // An untouched draft follows the results; an edited one only gets a warning.
  const resultKey = results.map((r) => r.result_id).join();
  useEffect(() => {
    if (resultKey && (!narrativeText || (stale && !edited))) void generateNarrative(lang, apaStrict);
  }, [resultKey, narrativeText, stale, edited, generateNarrative, lang, apaStrict]);

  // The summary covers every run the narrative uses, so each one needs its evaluation.
  useEffect(() => {
    for (const r of results) if (!interpretations[r.result_id]) void evaluateResult(r.result_id);
  }, [results, interpretations, evaluateResult]);

  const card = useMemo(() => buildScorecard(results, interpretations), [results, interpretations]);

  if (results.length === 0 && !narrativeText) {
    return (
      <div className="results-empty">
        <h2>{t(allResults.length > 0 ? "results.stale_title" : "results.none_title")}</h2>
        <p>{t(allResults.length > 0 ? "results.stale_body" : "results.none_body")}</p>
        <button className="primary-soft" onClick={() => setView("model")}>
          {t("results.to_model")}
        </button>
      </div>
    );
  }

  const { counts } = card;
  const checked = counts.pass + counts.warn + counts.fail;

  async function copyText() {
    if (!narrativeText) return;
    await navigator.clipboard.writeText(narrativeText);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  }

  function printPdf() {
    // The printed page is the read view; give React a frame to draw it.
    setMode("read");
    requestAnimationFrame(() => requestAnimationFrame(() => void exportPdf()));
  }

  return (
    <div
      className="narrative-view"
      style={
        {
          "--left-rail-w": `${leftWidth}px`,
          "--right-rail-w": `${rightWidth}px`,
        } as React.CSSProperties
      }
    >
      <aside className="rail left">
        <section className="rail-block">
          <h2>{t("narrative.settings")}</h2>
          <div className="field">
            <span>{t("narrative.language")}</span>
            <div className="segmented">
              <button
                className={lang === "id" ? "on" : ""}
                aria-pressed={lang === "id"}
                disabled={results.length === 0}
                onClick={() => lang !== "id" && void generateNarrative("id", apaStrict)}
              >
                Indonesia
              </button>
              <button
                className={lang === "en" ? "on" : ""}
                aria-pressed={lang === "en"}
                disabled={results.length === 0}
                onClick={() => lang !== "en" && void generateNarrative("en", apaStrict)}
              >
                English
              </button>
            </div>
          </div>
          <label className="check">
            <input
              type="checkbox"
              checked={apaStrict}
              disabled={results.length === 0}
              onChange={(e) => void generateNarrative(lang, e.target.checked)}
            />
            {t("narrative.apa_strict")}
          </label>
          <button disabled={results.length === 0} onClick={() => void generateNarrative(lang, apaStrict)}>
            {t("narrative.regenerate")}
          </button>
          {previous && <button onClick={restoreNarrative}>{t("narrative.restore_edit")}</button>}
        </section>

        {checked > 0 && (
          <section className="rail-block">
            <h2>{t("narrative.eval_summary")}</h2>
            <dl className="facts">
              {(["pass", "warn", "fail"] as const).map((status) => (
                <div key={status} className="fact-row">
                  <dt>{t(`results.verdict_${status}`)}</dt>
                  <dd className={`verdict-cell ${status}`}>{counts[status]}</dd>
                </div>
              ))}
            </dl>
            <p className="quiet">{t("narrative.eval_scope")}</p>
            <button type="button" onClick={showSummary}>
              {t("narrative.eval_open")}
            </button>
          </section>
        )}
      </aside>
      <Splitter
        side="left"
        size={leftWidth}
        min={180}
        max={380}
        setSize={setLeftWidth}
        label={t("app.resize_left")}
      />

      <section className="narrative-sheet">
        <header className="sheet-head">
          <div>
            <h1 className="report-title">{t("narrative.title")}</h1>
            <p className="quiet">{t("narrative.subtitle")}</p>
          </div>
          <div className="sheet-actions">
            <div className="segmented" role="group" aria-label={t("narrative.mode_label")}>
              <button
                className={mode === "read" ? "on" : ""}
                aria-pressed={mode === "read"}
                onClick={() => setMode("read")}
              >
                {t("narrative.mode_read")}
              </button>
              <button
                className={mode === "edit" ? "on" : ""}
                aria-pressed={mode === "edit"}
                onClick={() => setMode("edit")}
              >
                {t("narrative.mode_edit")}
              </button>
            </div>
            <button className="btn-icon" onClick={() => void copyText()}>
              {copied ? <IconCheck /> : <IconCopy />}
              <span>{copied ? t("results.copied") : t("narrative.copy")}</span>
            </button>
            <button className="btn-icon" onClick={printPdf}>
              <IconDownload />
              <span>{t("narrative.export_pdf")}</span>
            </button>
            <button className="primary btn-icon" onClick={() => void exportDocx(t("narrative.title"))}>
              <IconDownload />
              <span>{t("narrative.export_docx")}</span>
            </button>
          </div>
        </header>
        {stale && (edited || results.length === 0) && (
          <p className="stale-note" role="status">
            {t(results.length === 0 ? "narrative.stale_no_results" : "narrative.stale_edited")}
          </p>
        )}
        {mode === "edit" ? (
          <textarea
            className="narrative-editor"
            aria-label={t("narrative.title")}
            value={narrativeText}
            onChange={(e) => setNarrativeText(e.target.value)}
            spellCheck={false}
          />
        ) : (
          <article className="narrative-editor narrative-read manuscript" aria-label={t("narrative.title")}>
            <DraftText text={narrativeText} spans={spans ?? []} picked={picked} onPick={setPicked} />
            {!stale && <DraftTables list={tables} results={results} language={lang} />}
          </article>
        )}
      </section>

      <Splitter
        side="right"
        size={rightWidth}
        min={220}
        max={420}
        setSize={setRightWidth}
        label={t("app.resize_right")}
      />
      <aside className="rail right narrative-source">
        <section className="rail-block">
          <h2>{t("narrative.source_title")}</h2>
          {mode === "edit" ? (
            <p className="quiet">{t("narrative.source_in_edit")}</p>
          ) : !spans ? (
            <p className="quiet">{t("narrative.source_edited")}</p>
          ) : picked ? (
            <SourcePanel span={picked} results={allResults} />
          ) : (
            <p className="quiet">{t("narrative.source_empty")}</p>
          )}
        </section>
      </aside>
    </div>
  );
}
