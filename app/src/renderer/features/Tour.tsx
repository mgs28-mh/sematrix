// A short tour on the first start and from Help (docs/07). It is not modal: the app stays
// usable, and each step shows the screen it talks about.
import { useEffect } from "react";
import { useTranslation } from "react-i18next";
import { type View, useStore } from "../store";

const STEPS: { key: string; view: View }[] = [
  { key: "data", view: "data" },
  { key: "model", view: "model" },
  { key: "run", view: "model" },
  { key: "results", view: "results" },
  { key: "narrative", view: "narrative" },
];
const SEEN = "sematrix-tour-seen";

export function Tour() {
  const { t } = useTranslation();
  const step = useStore((s) => s.tour);
  const setTour = useStore((s) => s.setTour);
  const setView = useStore((s) => s.setView);
  // Only once the start has asked about recovery: that question comes first.
  const started = useStore((s) => s.startChecked && s.recovery.length === 0);

  useEffect(() => {
    if (!started || new URLSearchParams(window.location.search).has("smoke")) return;
    try {
      if (localStorage.getItem(SEEN)) return;
      localStorage.setItem(SEEN, "1");
    } catch {
      return;
    }
    setTour(0);
  }, [started, setTour]);

  const current = step === null ? undefined : STEPS[step];

  useEffect(() => {
    if (!current) return;
    setView(current.view);
    document.body.dataset.tour = current.key;
    return () => {
      delete document.body.dataset.tour;
    };
  }, [current, setView]);

  if (step === null || !current) return null;
  const last = step === STEPS.length - 1;
  return (
    <section className="tour" aria-labelledby="tour-title">
      <p className="quiet">{t("tour.count", { step: step + 1, total: STEPS.length })}</p>
      <h2 id="tour-title" aria-live="polite">
        {t(`tour.${current.key}.title`)}
      </h2>
      <p>{t(`tour.${current.key}.body`)}</p>
      <div className="tour-actions">
        {!last && (
          <button type="button" className="link-button" onClick={() => setTour(null)}>
            {t("tour.skip")}
          </button>
        )}
        <span className="grow" />
        {step > 0 && (
          <button type="button" className="btn-secondary" onClick={() => setTour(step - 1)}>
            {t("tour.back")}
          </button>
        )}
        <button type="button" className="btn-primary" onClick={() => setTour(last ? null : step + 1)}>
          {t(last ? "tour.done" : "tour.next")}
        </button>
      </div>
    </section>
  );
}
