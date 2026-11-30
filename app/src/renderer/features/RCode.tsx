// "Kode R": the script the engine writes from the result's recorded inputs and settings. For
// CB-SEM: the lavaan syntax of the model that run was fitted to.
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { useStore } from "../store";

/** The runs the engine writes a script for (export/r_code.py SUPPORTED). */
const SCRIPTED = new Set(["pls.run", "pls.bootstrap", "pls.predict"]);

export function RCode({ resultId }: { resultId: string }) {
  const { t } = useTranslation();
  const ready = useStore((s) => s.engine === "ready");
  const [open, setOpen] = useState(false);
  const [code, setCode] = useState<{ id: string; text: string | null } | null>(null);

  const result = useStore((s) => s.results.find((r) => r.result_id === resultId));
  const isCb = result?.kind === "cb.run" || result?.kind === "cb.invariance";
  const model = result?.inputs?.model;

  useEffect(() => {
    if (!open || !ready) return;
    let cancelled = false;
    async function read(): Promise<string | null> {
      if (isCb) {
        if (!model) return null;
        const reply = await window.sematrix.call<{ syntax: string }>("model.to_lavaan", { model });
        return reply.ok ? reply.result.syntax : null;
      }
      const reply = await window.sematrix.call<{ code: string }>("result.r_code", { result_id: resultId });
      return reply.ok ? reply.result.code : null;
    }
    void read().then((text) => {
      if (!cancelled) setCode({ id: resultId, text });
    });
    return () => {
      cancelled = true;
    };
  }, [open, ready, resultId, isCb, model]);

  const shown = code?.id === resultId ? code : null;
  if (!result || (!isCb && !SCRIPTED.has(result.kind))) return null;
  return (
    <details className="r-code-box" open={open} onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary>{t(isCb ? "results.lavaan_syntax" : "results.r_code")}</summary>
      {shown &&
        (shown.text === null ? (
          <p className="quiet">{t("results.r_code_unavailable")}</p>
        ) : (
          <pre className="r-code-pre">
            <code>{shown.text}</code>
          </pre>
        ))}
    </details>
  );
}
