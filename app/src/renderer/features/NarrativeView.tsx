// Chapter IV: the draft as a page whose numbers lead back to their table cells (docs/19 §3),
// an edit mode, the evaluation summary, and DOCX export.
import { type ReactNode, useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import type { AnalysisResult, NarrativeSpan } from "../../shared/rpc-types";
import { IconCheck, IconCopy, IconDownload } from "../components/Icons";
import { toDisplay } from "../lib/tables";
import { useStore, variantResults } from "../store";

const KIND_NAME: Record<string, string> = {
  "pls.run": "PLS Algorithm",
  "pls.bootstrap": "Bootstrapping",
  "pls.predict": "PLSpredict",
  "pls.plsc": "PLSc Algorithm",
  "pls.plsc_bootstrap": "PLSc Bootstrapping",
  "pls.mga": "MGA & MICOM",
  "cb.run": "CB-SEM (lavaan)",
  "data.describe": "Descriptives",
};

/** The page text with every traced number as a button; the rest stays plain text. */
function TracedText({
  text,
  spans,
  picked,
  onPick,
}: {
  text: string;
  spans: NarrativeSpan[];
  picked: NarrativeSpan | null;
  onPick: (span: NarrativeSpan) => void;
}) {
  const { t } = useTranslation();
  const parts: ReactNode[] = [];
  let at = 0;
  // Offsets are UTF-16 units, the same unit as JavaScript string indices.
  const ordered = [...spans].sort((a, b) => a.start - b.start);
  ordered.forEach((span, i) => {
    if (span.start < at || span.end > text.length) return;
    parts.push(text.slice(at, span.start));
    const shown = text.slice(span.start, span.end);
    parts.push(
      <button
        key={i}
        type="button"
        className={span === picked ? "trace-num picked" : "trace-num"}
        aria-pressed={span === picked}
        aria-label={t("narrative.trace_label", { value: shown })}
        onClick={() => onPick(span)}
      >
        {shown}
      </button>,
    );
    at = span.end;
  });
  parts.push(text.slice(at));
  return <>{parts}</>;
}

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
          <dd>{KIND_NAME[result.kind] ?? result.kind}</dd>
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
  const resultVariants = useStore((s) => s.resultVariants);
  const activeVariant = useStore((s) => s.activeVariant);
  const results = useMemo(
    () => variantResults({ results: allResults, resultVariants, activeVariant }),
    [allResults, resultVariants, activeVariant],
  );
  const interpretations = useStore((s) => s.interpretations);
  const evaluateResult = useStore((s) => s.evaluateResult);
  const narrativeText = useStore((s) => s.narrativeText);
  const spans = useStore((s) => s.narrativeSpans);
  const setNarrativeText = useStore((s) => s.setNarrativeText);
  const generateNarrative = useStore((s) => s.generateNarrative);
  const exportDocx = useStore((s) => s.exportDocx);
  const setView = useStore((s) => s.setView);
  const [lang, setLang] = useState<"id" | "en">(i18n.language === "en" ? "en" : "id");
  // Thesis default: p < 0.001 instead of p = 0.000 (APA 7).
  const [apaStrict, setApaStrict] = useState(true);
  const [copied, setCopied] = useState(false);
  const [mode, setMode] = useState<"read" | "edit">("read");
  const [rawPicked, setPicked] = useState<NarrativeSpan | null>(null);
  // A new draft brings new spans; a pick from the old one no longer points anywhere.
  const picked = rawPicked && spans?.includes(rawPicked) ? rawPicked : null;

  useEffect(() => {
    if (results.length > 0 && !narrativeText) {
      void generateNarrative(lang, apaStrict);
    }
  }, [results.length, narrativeText, generateNarrative, lang, apaStrict]);

  // The summary covers every run the narrative uses, so each one needs its evaluation.
  useEffect(() => {
    for (const r of results) if (!interpretations[r.result_id]) void evaluateResult(r.result_id);
  }, [results, interpretations, evaluateResult]);

  if (results.length === 0) {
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

  // Quality checks over all runs (descriptive rules are not counted by the engine).
  const evaluated = results.map((r) => interpretations[r.result_id]).filter((i) => i !== undefined);
  const counts = evaluated.reduce(
    (sum, i) => ({
      pass: sum.pass + i.summary.pass,
      warn: sum.warn + i.summary.warn,
      fail: sum.fail + i.summary.fail,
    }),
    { pass: 0, warn: 0, fail: 0 },
  );

  async function copyText() {
    if (!narrativeText) return;
    await navigator.clipboard.writeText(narrativeText);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  }

  return (
    <div className="narrative-view">
      <aside className="rail left">
        <section className="rail-block">
          <h2>{t("narrative.settings")}</h2>
          <div className="field">
            <span>{t("narrative.language")}</span>
            <div className="segmented">
              <button
                className={lang === "id" ? "on" : ""}
                onClick={() => {
                  setLang("id");
                  void generateNarrative("id", apaStrict);
                }}
              >
                Indonesia
              </button>
              <button
                className={lang === "en" ? "on" : ""}
                onClick={() => {
                  setLang("en");
                  void generateNarrative("en", apaStrict);
                }}
              >
                English
              </button>
            </div>
          </div>
          <label className="check">
            <input
              type="checkbox"
              checked={apaStrict}
              onChange={(e) => {
                setApaStrict(e.target.checked);
                void generateNarrative(lang, e.target.checked);
              }}
            />
            {t("narrative.apa_strict")}
          </label>
          <button onClick={() => void generateNarrative(lang, apaStrict)}>{t("narrative.regenerate")}</button>
        </section>

        {evaluated.length > 0 && (
          <section className="rail-block">
            <h2>{t("narrative.eval_summary")}</h2>
            <div className="eval-counts">
              <span className="eval-pill pass">✓ {counts.pass}</span>
              <span className="eval-pill warn">⚠ {counts.warn}</span>
              <span className="eval-pill fail">✗ {counts.fail}</span>
            </div>
            <p className="quiet">{t("narrative.eval_hint")}</p>
          </section>
        )}
      </aside>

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
            <button className="primary btn-icon" onClick={() => void exportDocx(t("narrative.title"))}>
              <IconDownload />
              <span>{t("narrative.export_docx")}</span>
            </button>
          </div>
        </header>
        {mode === "edit" ? (
          <textarea
            className="narrative-editor"
            aria-label={t("narrative.title")}
            value={narrativeText}
            onChange={(e) => setNarrativeText(e.target.value)}
            spellCheck={false}
          />
        ) : (
          <article className="narrative-editor narrative-read" aria-label={t("narrative.title")}>
            {spans ? (
              <TracedText text={narrativeText} spans={spans} picked={picked} onPick={setPicked} />
            ) : (
              narrativeText
            )}
          </article>
        )}
      </section>

      <aside className="rail right narrative-source">
        <section className="rail-block">
          <h2>{t("narrative.source_title")}</h2>
          {mode === "edit" ? (
            <p className="quiet">{t("narrative.source_in_edit")}</p>
          ) : !spans ? (
            <p className="quiet">{t("narrative.source_edited")}</p>
          ) : picked ? (
            <SourcePanel span={picked} results={results} />
          ) : (
            <p className="quiet">{t("narrative.source_empty")}</p>
          )}
        </section>
      </aside>
    </div>
  );
}
