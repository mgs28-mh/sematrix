// "A newer version is in the team's folder" (ADR-026, W5.5). Only a checked installer can start.
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useStore } from "../store";

export function UpdateNotice({ inDialog = false }: { inDialog?: boolean }) {
  const { t } = useTranslation();
  const info = useStore((s) => s.updateInfo);
  const dismissed = useStore((s) => s.updateDismissed);
  const busy = useStore((s) => s.job !== null || s.engine !== "ready");
  const install = useStore((s) => s.installUpdate);
  const [starting, setStarting] = useState(false);

  if (!info) return null;
  if (info.problem) {
    return inDialog ? (
      <p className="problem">{t(`update.${info.problem}`, { version: info.latest_version ?? "" })}</p>
    ) : null;
  }
  if (info.sha256_ok === false) {
    return inDialog ? <p className="problem">{t("errors.UPDATE_SHA_MISMATCH")}</p> : null;
  }
  if (!info.available || (dismissed && !inDialog)) return null;

  return (
    <div className={inDialog ? "update-notice in-dialog" : "alert update-notice"} role="status">
      <span>
        {t("about.update_available", { version: info.latest_version ?? "" })}
        {info.notes ? ` ${info.notes}` : ""}
        {!info.installable && ` ${t("update.not_verifiable")}`}
      </span>
      <span className="update-actions">
        {info.installable && (
          <button
            type="button"
            className="btn-secondary"
            disabled={busy || starting}
            onClick={() => {
              setStarting(true);
              void install().finally(() => setStarting(false));
            }}
          >
            {t(starting ? "update.checking" : "update.install")}
          </button>
        )}
        {!inDialog && (
          <button
            type="button"
            className="link-button"
            onClick={() => useStore.setState({ updateDismissed: true })}
          >
            {t("update.later")}
          </button>
        )}
      </span>
    </div>
  );
}
