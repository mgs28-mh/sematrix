// lavaan syntax in and out (W4.7, ADR-053). The engine parses it through lavaan; what a drawn
// model cannot hold is refused, so nothing is lost without a message.
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { AppDialog } from "../components/AppDialog";
import { toModelSpec } from "../lib/model";
import { type AppError, useStore } from "../store";

function Editor({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation();
  const importSyntax = useStore((s) => s.importSyntax);
  const busy = useStore((s) => s.engine !== "ready" || s.job !== null);
  const [text, setText] = useState("");
  const [problem, setProblem] = useState<AppError | null>(null);
  const [reading, setReading] = useState(false);

  useEffect(() => {
    const { constructs, paths, moderations, hypotheses, covariances } = useStore.getState();
    if (constructs.length === 0) return;
    let cancelled = false;
    const model = toModelSpec(constructs, paths, moderations, hypotheses, covariances);
    void window.semora.call<{ syntax: string }>("model.to_lavaan", { model }).then((reply) => {
      if (cancelled) return;
      // Typed while it loaded: that text stays.
      if (reply.ok) setText((typed) => typed || reply.result.syntax);
      else setProblem({ code: reply.error.dataCode ?? "unknown", message: reply.error.message });
    });
    return () => {
      cancelled = true;
    };
  }, []);

  async function apply() {
    setReading(true);
    setProblem(null);
    const failed = await importSyntax(text);
    setReading(false);
    if (!failed) onClose();
    else if (failed.code !== "CANCELLED") setProblem(failed);
  }

  return (
    <AppDialog
      open
      wide
      onClose={onClose}
      title={t("syntax.title")}
      actions={
        <>
          <p className="run-reason" role="status">
            {reading ? t("syntax.reading") : ""}
          </p>
          <button type="button" className="btn-secondary" onClick={onClose}>
            {t("project.cancel")}
          </button>
          <button
            type="button"
            className="btn-primary"
            disabled={busy || reading || text.trim() === ""}
            onClick={() => void apply()}
          >
            {t("syntax.apply")}
          </button>
        </>
      }
    >
      <p>{t("syntax.body")}</p>
      <textarea
        className="syntax-input"
        aria-label={t("syntax.title")}
        spellCheck={false}
        rows={10}
        placeholder={t("syntax.placeholder")}
        value={text}
        onChange={(e) => setText(e.target.value)}
      />
      <p className="quiet">{t("syntax.limits")}</p>
      {problem && (
        <p className="problem" role="alert">
          {t(`errors.${problem.code}`, { defaultValue: t("errors.unknown") })} {problem.message}
        </p>
      )}
    </AppDialog>
  );
}

export function SyntaxButton() {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className="syntax-open" onClick={() => setOpen(true)}>
        {t("syntax.open")}
      </button>
      {open && <Editor onClose={() => setOpen(false)} />}
    </>
  );
}
