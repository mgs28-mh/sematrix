// Minimum sample size, inverse square root method (Kock & Hadaya, 2018). The engine computes it.
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { AppDialog } from "../components/AppDialog";
import { useCurrentResults } from "../hooks";
import { formatPercent } from "../lib/format";
import { useStore } from "../store";

interface MinN {
  one_tailed: number;
  two_tailed: number;
}

interface CbPower {
  power: number | null;
  min_n: number | null;
}

export function SampleSizeDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t } = useTranslation();
  const n = useStore((s) => s.dataset?.rows);
  const ready = useStore((s) => s.engine === "ready");
  const [text, setText] = useState("0.2");
  const [answer, setAnswer] = useState<{ path: number; min: MinN } | null>(null);
  const [typedDf, setTypedDf] = useState<string | null>(null);
  const [rmsea0Text, setRmsea0Text] = useState("0.05");
  const [rmsea1Text, setRmsea1Text] = useState("0.08");
  const [cbPower, setCbPower] = useState<{
    df: number;
    rmsea0: number;
    rmsea1: number;
    res: CbPower | null;
  } | null>(null);
  // The df of the CB-SEM run on screen; there is no sensible default without one.
  const fit = useCurrentResults().find((r) => r.kind === "cb.run")?.tables.cb_fit_measures;
  const fittedDf = fit?.kind === "list" ? fit.data.find((row) => row[0] === "df")?.[1] : undefined;
  const dfText = typedDf ?? (typeof fittedDf === "number" ? String(fittedDf) : "");
  // A decimal comma is how Indonesian users type it.
  const path = Number(text.replace(",", "."));
  const valid = text.trim() !== "" && Math.abs(path) > 0 && Math.abs(path) < 1;
  const dfVal = Number.parseInt(dfText, 10);
  const dfValid = Number.isInteger(dfVal) && dfVal >= 1 && dfVal <= 10000;
  const rmsea0 = Number(rmsea0Text.replace(",", "."));
  const rmsea1 = Number(rmsea1Text.replace(",", "."));
  const rmseaValid =
    rmsea0Text.trim() !== "" &&
    rmsea1Text.trim() !== "" &&
    Number.isFinite(rmsea0) &&
    Number.isFinite(rmsea1) &&
    rmsea0 >= 0 &&
    rmsea1 >= 0 &&
    rmsea0 < 1 &&
    rmsea1 < 1 &&
    Math.abs(rmsea1 - rmsea0) >= 1e-6;

  useEffect(() => {
    if (!open || !ready || !valid) return;
    let cancelled = false;
    void window.sematrix.call<MinN>("sample.min_n", { min_path: path }).then((reply) => {
      if (!cancelled && reply.ok) setAnswer({ path, min: reply.result });
    });
    return () => {
      cancelled = true;
    };
  }, [open, ready, valid, path]);

  useEffect(() => {
    if (!open || !ready || !dfValid || !rmseaValid) return;
    let cancelled = false;
    void window.sematrix
      .call<CbPower>("sample.cb_power", {
        df: dfVal,
        rmsea0,
        rmsea1,
        ...(n !== undefined ? { n } : {}),
      })
      .then((reply) => {
        if (!cancelled) {
          setCbPower({ df: dfVal, rmsea0, rmsea1, res: reply.ok ? reply.result : null });
        }
      });
    return () => {
      cancelled = true;
    };
  }, [open, ready, dfValid, dfVal, rmseaValid, rmsea0, rmsea1, n]);

  const shown = valid && answer?.path === path ? answer.min : null;
  const cbMatches =
    dfValid && rmseaValid && cbPower?.df === dfVal && cbPower.rmsea0 === rmsea0 && cbPower.rmsea1 === rmsea1;
  const shownCb = cbMatches ? cbPower.res : null;

  return (
    <AppDialog
      open={open}
      onClose={onClose}
      title={t("sample.title")}
      actions={
        <button type="button" className="btn-secondary" onClick={onClose}>
          {t("about.close")}
        </button>
      }
    >
      <p>{t("sample.body")}</p>
      <label className="setting">
        <span>{t("sample.min_path")}</span>
        <input inputMode="decimal" value={text} onChange={(e) => setText(e.target.value)} />
      </label>
      {!valid && <p className="problem">{t("sample.invalid")}</p>}
      {shown && (
        <dl className="facts sample-answer" role="status">
          <div className="fact-row">
            <dt>{t("sample.one_tailed")}</dt>
            <dd>{shown.one_tailed}</dd>
          </div>
          <div className="fact-row">
            <dt>{t("sample.two_tailed")}</dt>
            <dd>{shown.two_tailed}</dd>
          </div>
          {n !== undefined && (
            <div className="fact-row">
              <dt>{t("sample.your_n")}</dt>
              <dd>{n}</dd>
            </div>
          )}
        </dl>
      )}
      <p className="quiet">{t("sample.method")}</p>
      <hr />
      <h3>{t("sample.cb_title")}</h3>
      <label className="setting">
        <span>{t("sample.cb_df")}</span>
        <input type="number" min={1} value={dfText} onChange={(e) => setTypedDf(e.target.value)} />
      </label>
      <label className="setting">
        <span>{t("sample.cb_rmsea0")}</span>
        <input inputMode="decimal" value={rmsea0Text} onChange={(e) => setRmsea0Text(e.target.value)} />
      </label>
      <label className="setting">
        <span>{t("sample.cb_rmsea1")}</span>
        <input inputMode="decimal" value={rmsea1Text} onChange={(e) => setRmsea1Text(e.target.value)} />
      </label>
      {!dfValid && <p className="quiet">{t("sample.cb_need_df")}</p>}
      {dfValid && !rmseaValid && <p className="problem">{t("sample.cb_rmsea_invalid")}</p>}
      {dfValid && rmseaValid && !cbMatches && (
        <p className="quiet" role="status">
          {t("sample.cb_loading")}
        </p>
      )}
      {cbMatches && !cbPower.res && <p className="problem">{t("sample.cb_failed")}</p>}
      {shownCb && (
        <dl className="facts sample-answer" role="status">
          {shownCb.min_n !== null && (
            <div className="fact-row">
              <dt>{t("sample.cb_min_n")}</dt>
              <dd>{shownCb.min_n}</dd>
            </div>
          )}
          {shownCb.power !== null && (
            <div className="fact-row">
              <dt>{t("sample.cb_power")}</dt>
              <dd>{formatPercent(Math.round(shownCb.power * 1000) / 1000)}</dd>
            </div>
          )}
        </dl>
      )}
    </AppDialog>
  );
}
