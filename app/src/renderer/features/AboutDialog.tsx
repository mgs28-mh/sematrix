// Help > About SEMora: versions, R package citations, third-party licenses.
import { useTranslation } from "react-i18next";
import { AppDialog } from "../components/AppDialog";
import { useStore } from "../store";

const CITATIONS = [
  "Ray, S., Danks, N. P., & Calero Valdez, A. (2022). SEMinR: Building and estimating structural equation models using R.",
  "Rademaker, M. E., & Schuberth, F. (2020). cSEM: Composite-based structural equation modeling.",
  "Rosseel, Y. (2012). lavaan: An R package for structural equation modeling. Journal of Statistical Software, 48(2), 1–36.",
  "Jorgensen, T. D., Pornprasertmanit, S., Schoemann, A. M., & Rosseel, Y. (2022). semTools: Useful tools for structural equation modeling.",
];

const LICENSES = [
  "SEMora UI & Orchestrator: MIT / Proprietary project workspace",
  "IBM Plex Sans & Literata fonts: SIL Open Font License 1.1 (OFL-1.1)",
  "Electron, React, @xyflow/react, Zustand, i18next, react-i18next: MIT",
  "Material Symbols icon shapes (Google, inlined as SVG paths): Apache-2.0",
  "Python, pandas, numpy, pyarrow, python-docx, openpyxl, PyYAML: BSD / PSF / MIT",
  "R runtime, seminr, cSEM, lavaan, semTools: GPL-2 / GPL-3",
];

export function AboutDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t } = useTranslation();
  const hello = useStore((s) => s.hello);
  const updateInfo = useStore((s) => s.updateInfo);

  return (
    <AppDialog
      open={open}
      onClose={onClose}
      wide
      title={`SEMora ${hello?.app_version ?? ""}`}
      actions={
        <button type="button" className="btn-primary" onClick={onClose}>
          {t("about.close")}
        </button>
      }
    >
      <p className="quiet">
        {t("about.r_version")}: {hello?.r_version ?? "-"}
      </p>
      {updateInfo?.available && (
        <p className="problem">
          {t("about.update_available", { version: updateInfo.latest_version ?? "" })}{" "}
          {updateInfo.notes ? `(${updateInfo.notes})` : ""}
        </p>
      )}
      <h3>{t("about.citations")}</h3>
      <ul className="about-list">
        {CITATIONS.map((c) => (
          <li key={c}>{c}</li>
        ))}
      </ul>
      <h3>{t("about.licenses")}</h3>
      <ul className="about-list">
        {LICENSES.map((l) => (
          <li key={l}>{l}</li>
        ))}
      </ul>
    </AppDialog>
  );
}
