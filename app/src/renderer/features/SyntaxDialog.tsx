// lavaan or LISREL SIMPLIS syntax in and out (W4.7, ADR-053, ADR-058). lavaan syntax is parsed by
// lavaan, SIMPLIS (no `~`) by the engine; what a drawn model cannot hold is refused, so nothing
// is lost without a message.
import { useEffect, useRef, useState } from "react";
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
  const [dialect, setDialect] = useState<"lavaan" | "simplis">("lavaan");
  // The text last filled in from the model: switching the style replaces it, not what was typed.
  const shown = useRef("");

  useEffect(() => {
    const { constructs, paths, moderations, hypotheses, covariances } = useStore.getState();
    if (constructs.length === 0) return;
    let cancelled = false;
    const model = toModelSpec(constructs, paths, moderations, hypotheses, covariances);
    void window.sematrix.call<{ syntax: string }>("model.to_lavaan", { model, dialect }).then((reply) => {
      if (cancelled) return;
      if (reply.ok) {
        const before = shown.current;
        setText((typed) => (typed === "" || typed === before ? reply.result.syntax : typed));
        shown.current = reply.result.syntax;
      } else setProblem({ code: reply.error.dataCode ?? "unknown", message: reply.error.message });
    });
    return () => {
      cancelled = true;
    };
  }, [dialect]);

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
      <label className="setting">
        <span>{t("syntax.dialect")}</span>
        <select value={dialect} onChange={(e) => setDialect(e.target.value as "lavaan" | "simplis")}>
          <option value="lavaan">lavaan</option>
          <option value="simplis">LISREL (SIMPLIS)</option>
        </select>
      </label>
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
