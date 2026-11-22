// Minimum sample size, inverse square root method (Kock & Hadaya, 2018). The engine computes it.
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { AppDialog } from "../components/AppDialog";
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
  const [dfText, setDfText] = useState("35");
  const [cbPower, setCbPower] = useState<{ df: number; res: CbPower } | null>(null);
  // A decimal comma is how Indonesian users type it.
  const path = Number(text.replace(",", "."));
  const valid = text.trim() !== "" && Math.abs(path) > 0 && Math.abs(path) < 1;
  const dfVal = Number.parseInt(dfText, 10);
  const dfValid = Number.isInteger(dfVal) && dfVal >= 1;

  useEffect(() => {
    if (!open || !ready || !valid) return;
    let cancelled = false;
    void window.semora.call<MinN>("sample.min_n", { min_path: path }).then((reply) => {
      if (!cancelled && reply.ok) setAnswer({ path, min: reply.result });
    });
    return () => {
      cancelled = true;
    };
  }, [open, ready, valid, path]);

  useEffect(() => {
    if (!open || !ready || !dfValid) return;
    let cancelled = false;
    void window.semora
      .call<CbPower>("sample.cb_power", { df: dfVal, ...(n !== undefined ? { n } : {}) })
      .then((reply) => {
        if (!cancelled && reply.ok) setCbPower({ df: dfVal, res: reply.result });
      });
    return () => {
      cancelled = true;
    };
  }, [open, ready, dfValid, dfVal, n]);

  const shown = valid && answer?.path === path ? answer.min : null;
  const shownCb = dfValid && cbPower?.df === dfVal ? cbPower.res : null;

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
        <input type="number" min={1} value={dfText} onChange={(e) => setDfText(e.target.value)} />
      </label>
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
              <dd>{(shownCb.power * 100).toFixed(1)}%</dd>
            </div>
          )}
        </dl>
      )}
    </AppDialog>
  );
}
