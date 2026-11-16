// ADR-027: export logs, versions and the model as a ZIP. Research data only when ticked.
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { IconLifebuoy } from "../components/Icons";
import { useStore } from "../store";

export function DiagnosticsButton() {
  const { t } = useTranslation();
  const ready = useStore((s) => s.engine === "ready");
  const exportDiagnostics = useStore((s) => s.exportDiagnostics);
  const dialog = useRef<HTMLDialogElement>(null);
  const [includeData, setIncludeData] = useState(false);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const el = dialog.current;
    if (!el) return;
    if (open && !el.open) el.showModal();
    if (!open && el.open) el.close();
  }, [open]);

  function show() {
    setIncludeData(false); // never remembered: each export asks again
    setOpen(true);
  }

  async function confirm() {
    setOpen(false);
    await exportDiagnostics(includeData);
  }

  return (
    <>
      <button
        className="btn-icon-only"
        title={t("diagnostics.open")}
        aria-label={t("diagnostics.open")}
        disabled={!ready}
        onClick={show}
      >
        <IconLifebuoy />
      </button>
      <dialog ref={dialog} className="diag-dialog" onClose={() => setOpen(false)}>
        <h2>{t("diagnostics.title")}</h2>
        <p>{t("diagnostics.body")}</p>
        <label className="diag-check">
          <input type="checkbox" checked={includeData} onChange={(e) => setIncludeData(e.target.checked)} />
          <span>{t("diagnostics.include_data")}</span>
        </label>
        <div className="diag-actions">
          <button onClick={() => setOpen(false)}>{t("diagnostics.cancel")}</button>
          <button className="primary" onClick={() => void confirm()}>
            {t("diagnostics.export")}
          </button>
        </div>
      </dialog>
    </>
  );
}
