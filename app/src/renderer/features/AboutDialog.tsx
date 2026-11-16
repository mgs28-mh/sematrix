import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useStore } from "../store";

const CITATIONS = [
  "Ray, S., Danks, N. P., & Calero Valdez, A. (2022). SEMinR: Building and estimating structural equation models using R.",
  "Rademaker, M. E., & Schuberth, F. (2020). cSEM: Composite-based structural equation modeling.",
  "Rosseel, Y. (2012). lavaan: An R package for structural equation modeling. Journal of Statistical Software, 48(2), 1–36.",
  "Jorgensen, T. D., Pornprasertmanit, S., Schoemann, A. M., & Rosseel, Y. (2022). semTools: Useful tools for structural equation modeling.",
];

const LICENSES = [
  "SEMora UI & Orchestrator: MIT / Proprietary project workspace",
  "Electron, React, @xyflow/react, Zustand, i18next, Apache ECharts: MIT / Apache-2.0",
  "Python, pandas, numpy, pyarrow, python-docx, openpyxl, PyYAML: BSD / PSF / MIT",
  "R runtime, seminr, cSEM, lavaan, semTools: GPL-2 / GPL-3",
];

export function AboutButton() {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const hello = useStore((s) => s.hello);
  const updateInfo = useStore((s) => s.updateInfo);

  return (
    <>
      <button type="button" className="btn-icon" onClick={() => setOpen(true)}>
        <span>{t("about.button")}</span>
      </button>
      {open && (
        <div className="modal-backdrop" role="dialog" aria-modal="true">
          <div className="modal-card">
            <h3>SEMora {hello?.app_version ?? ""}</h3>
            <p className="muted">
              {t("about.r_version")}: {hello?.r_version ?? "-"}
            </p>
            {updateInfo?.available && (
              <p className="problem">
                {t("about.update_available", { version: updateInfo.latest_version ?? "" })}{" "}
                {updateInfo.notes ? `(${updateInfo.notes})` : ""}
              </p>
            )}
            <h4>{t("about.citations")}</h4>
            <ul className="about-list">
              {CITATIONS.map((c) => (
                <li key={c}>{c}</li>
              ))}
            </ul>
            <h4>{t("about.licenses")}</h4>
            <ul className="about-list">
              {LICENSES.map((l) => (
                <li key={l}>{l}</li>
              ))}
            </ul>
            <div className="modal-actions">
              <button type="button" className="btn-primary" onClick={() => setOpen(false)}>
                {t("about.close")}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
