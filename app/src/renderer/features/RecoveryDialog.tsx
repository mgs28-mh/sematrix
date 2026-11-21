// Offers crash snapshots left by an earlier session (ADR-025, ADR-040).
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { AppDialog } from "../components/AppDialog";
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
  if (!item) return null;
  const name = item.project_path ? baseName(item.project_path) : t("project.recovery_untitled");
  const when = new Date(item.saved_at).toLocaleString(i18n.language);
  return (
    <AppDialog
      open={!later}
      // Escape means "not now": the snapshot stays for the next start.
      onClose={() => setLater(true)}
      title={t("project.recovery_title")}
      actions={
        <>
          <button type="button" className="btn-secondary" onClick={() => setLater(true)}>
            {t("project.recovery_later")}
          </button>
          <button type="button" className="btn-secondary" onClick={() => void discardRecovery(item.key)}>
            {t("project.recovery_discard")}
          </button>
          <button type="button" className="btn-primary" onClick={() => void recover(item)}>
            {t("project.recovery_restore")}
          </button>
        </>
      }
    >
      <p>{t("project.recovery_body", { name, when })}</p>
    </AppDialog>
  );
}
