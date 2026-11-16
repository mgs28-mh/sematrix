// Offers crash snapshots left by an earlier session (ADR-025, ADR-040).
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useStore } from "../store";

function baseName(filePath: string): string {
  return filePath.split(/[\\/]/).pop() ?? filePath;
}

export function RecoveryDialog() {
  const { t, i18n } = useTranslation();
  const recovery = useStore((s) => s.recovery);
  const recover = useStore((s) => s.recover);
  const discardRecovery = useStore((s) => s.discardRecovery);
  const [later, setLater] = useState(false);
  const item = recovery[0];
  if (!item || later) return null;
  const name = item.project_path ? baseName(item.project_path) : t("project.recovery_untitled");
  const when = new Date(item.saved_at).toLocaleString(i18n.language);
  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true">
      <div className="modal-card">
        <h3>{t("project.recovery_title")}</h3>
        <p>{t("project.recovery_body", { name, when })}</p>
        <div className="modal-actions">
          <button type="button" className="btn-primary" onClick={() => void recover(item)}>
            {t("project.recovery_restore")}
          </button>
          <button type="button" className="btn-secondary" onClick={() => void discardRecovery(item.key)}>
            {t("project.recovery_discard")}
          </button>
          <button type="button" className="btn-secondary" onClick={() => setLater(true)}>
            {t("project.recovery_later")}
          </button>
        </div>
      </div>
    </div>
  );
}
