// Chapter IV / Narrative generator view: evaluation summary, editable draft, and DOCX export.
import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { IconCheck, IconCopy, IconDownload } from "../components/Icons";
import { useStore, variantResults } from "../store";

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
  const setNarrativeText = useStore((s) => s.setNarrativeText);
  const generateNarrative = useStore((s) => s.generateNarrative);
  const exportDocx = useStore((s) => s.exportDocx);
  const setView = useStore((s) => s.setView);
  const [lang, setLang] = useState<"id" | "en">(i18n.language === "en" ? "en" : "id");
  // Thesis default: p < 0.001 instead of p = 0.000 (APA 7).
  const [apaStrict, setApaStrict] = useState(true);
  const [copied, setCopied] = useState(false);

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
        <textarea
          className="narrative-editor"
          value={narrativeText}
          onChange={(e) => setNarrativeText(e.target.value)}
          spellCheck={false}
        />
      </section>
    </div>
  );
}
