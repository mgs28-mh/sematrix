// Help > About SEMora: versions, R package citations, third-party licenses.
import { useTranslation } from "react-i18next";
import { AppDialog } from "../components/AppDialog";
import licenses from "../assets/licenses.json";
import { useStore } from "../store";
import { UpdateNotice } from "./UpdateNotice";

const CITATIONS = [
  "Ray, S., Danks, N. P., & Calero Valdez, A. (2022). SEMinR: Building and estimating structural equation models using R.",
  "Rademaker, M. E., & Schuberth, F. (2020). cSEM: Composite-based structural equation modeling.",
  "Rosseel, Y. (2012). lavaan: An R package for structural equation modeling. Journal of Statistical Software, 48(2), 1–36.",
  "Jorgensen, T. D., Pornprasertmanit, S., Schoemann, A. M., & Rosseel, Y. (2022). semTools: Useful tools for structural equation modeling.",
];

const PROJECT_LICENSES = [
  "IBM Plex Sans, Literata: SIL Open Font License 1.1",
  "Material Symbols icon shapes (Google, inlined as SVG paths): Apache-2.0",
];

export function AboutDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t } = useTranslation();
  const hello = useStore((s) => s.hello);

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
      <UpdateNotice inDialog />
      <h3>{t("about.citations")}</h3>
      <ul className="about-list">
        {CITATIONS.map((c) => (
          <li key={c}>{c}</li>
        ))}
      </ul>
      <h3>{t("about.licenses")}</h3>
      <ul className="about-list">
        {PROJECT_LICENSES.map((l) => (
          <li key={l}>{l}</li>
        ))}
      </ul>
      {licenses.groups.map((group) => (
        <details key={group.name} className="setting-more">
          <summary>
            {group.name} ({group.packages.length})
          </summary>
          <ul className="about-list">
            {group.packages.map((p) => (
              <li key={`${p.name} ${p.version}`}>
                {p.name} {p.version}: {p.license}
              </li>
            ))}
          </ul>
        </details>
      ))}
    </AppDialog>
  );
}
