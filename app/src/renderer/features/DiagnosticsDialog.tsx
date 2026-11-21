// ADR-027: export logs, versions and the model as a ZIP. Research data only when ticked.
// Opened from Help > Diagnostic package.
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { AppDialog } from "../components/AppDialog";
import { useStore } from "../store";

export function DiagnosticsDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t } = useTranslation();
  const ready = useStore((s) => s.engine === "ready");
  const exportDiagnostics = useStore((s) => s.exportDiagnostics);
  const [includeData, setIncludeData] = useState(false);

  // Never remembered: each export asks again, so the box is cleared on every close.
  function close() {
    setIncludeData(false);
    onClose();
  }

  async function confirm() {
    const withData = includeData;
    close();
    await exportDiagnostics(withData);
  }

  return (
    <AppDialog
      open={open}
      onClose={close}
      title={t("diagnostics.title")}
      actions={
        <>
          <button type="button" className="btn-secondary" onClick={close}>
            {t("diagnostics.cancel")}
          </button>
          <button type="button" className="btn-primary" disabled={!ready} onClick={() => void confirm()}>
            {t("diagnostics.export")}
          </button>
        </>
      }
    >
      <p>{t("diagnostics.body")}</p>
      <label className="check diag-check">
        <input type="checkbox" checked={includeData} onChange={(e) => setIncludeData(e.target.checked)} />
        <span>{t("diagnostics.include_data")}</span>
      </label>
    </AppDialog>
  );
}
