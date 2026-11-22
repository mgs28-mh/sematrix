// The question asked before work is lost or replaced (store `question`).
import { useTranslation } from "react-i18next";
import { AppDialog } from "../components/AppDialog";
import { useStore } from "../store";

export function QuestionDialog() {
  const { t } = useTranslation();
  const question = useStore((s) => s.question);
  const answer = useStore((s) => s.answer);
  if (!question) return null;

  const { kind } = question;
  const canSave = kind === "leave" || (kind === "replace_data" && question.canSave);
  return (
    <AppDialog
      open
      onClose={() => answer("cancel")}
      title={t(`question.${kind}.title`)}
      actions={
        <>
          {/* First in the DOM, so it has the focus: Enter never loses work. */}
          <button type="button" className="btn-secondary" onClick={() => answer("cancel")}>
            {t(`question.${kind}.cancel`)}
          </button>
          <button
            type="button"
            className={canSave ? "btn-secondary" : "btn-primary"}
            onClick={() => answer("proceed")}
          >
            {t(`question.${kind}.proceed`)}
          </button>
          {canSave && (
            <button type="button" className="btn-primary" onClick={() => answer("save")}>
              {t("question.save")}
            </button>
          )}
        </>
      }
    >
      <p>
        {kind === "replace_data"
          ? t(question.reread ? "question.replace_data.body_reread" : "question.replace_data.body", {
              file: question.file,
            })
          : t(`question.${kind}.body`)}
      </p>
      {kind === "replace_data" && question.clearsModel && (
        <p className="problem">{t("question.replace_data.clears_model")}</p>
      )}
    </AppDialog>
  );
}
