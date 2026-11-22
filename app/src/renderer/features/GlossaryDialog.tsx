// Help > Glosarium: the terms of the SmartPLS and AMOS style reports (docs/07, docs/18).
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { AppDialog } from "../components/AppDialog";

const TERMS = [
  "construct",
  "indicator",
  "mode",
  "role",
  "loading",
  "weight",
  "reliability",
  "ave",
  "htmt",
  "fornell",
  "vif",
  "path",
  "r2",
  "f2",
  "q2",
  "bootstrap",
  "interval",
  "mediation",
  "moderation",
  "hoc",
  "plsc",
  "mga",
  "cvpat",
  "srmr",
  "cfi",
  "rmsea",
  "gfi",
  "fiml",
  "mi",
  "covariance",
  "invariance",
  "latent_mean",
  "lrt",
  "power",
  "seed",
  "status",
] as const;

function Glossary({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation();
  const [query, setQuery] = useState("");
  const needle = query.trim().toLowerCase();
  const shown = TERMS.map((key) => ({
    key,
    term: t(`glossary.items.${key}.term`),
    meaning: t(`glossary.items.${key}.meaning`),
  })).filter((item) => `${item.term} ${item.meaning}`.toLowerCase().includes(needle));
  return (
    <AppDialog
      open
      wide
      onClose={onClose}
      title={t("glossary.title")}
      actions={
        <button type="button" className="btn-primary" onClick={onClose}>
          {t("about.close")}
        </button>
      }
    >
      <input
        type="search"
        aria-label={t("glossary.search")}
        placeholder={t("glossary.search")}
        value={query}
        onChange={(e) => setQuery(e.target.value)}
      />
      {shown.length === 0 ? (
        <p className="quiet">{t("glossary.none", { query })}</p>
      ) : (
        <dl className="glossary">
          {shown.map((item) => (
            <div key={item.key}>
              <dt>{item.term}</dt>
              <dd>{item.meaning}</dd>
            </div>
          ))}
        </dl>
      )}
    </AppDialog>
  );
}

export function GlossaryDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  return open ? <Glossary onClose={onClose} /> : null;
}
