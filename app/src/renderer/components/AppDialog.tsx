// The one dialog shell (About, diagnostics, recovery, save conflict, new project, delete variant).
// A native <dialog> opened with showModal(): the rest of the app is inert, so focus stays inside;
// Escape closes it (when closing is allowed); focus goes back to whatever opened it.
import { type ReactNode, useEffect, useId, useRef } from "react";
import { useTranslation } from "react-i18next";
import { IconX } from "./Icons";

export function AppDialog({
  open,
  onClose,
  title,
  children,
  actions,
  wide = false,
}: {
  open: boolean;
  /** Escape and the title-bar close button call this; omit it for a choice that must be answered. */
  onClose?: () => void;
  title: ReactNode;
  children: ReactNode;
  actions: ReactNode;
  wide?: boolean;
}) {
  const { t } = useTranslation();
  const ref = useRef<HTMLDialogElement>(null);
  const returnTo = useRef<HTMLElement | null>(null);
  const titleId = useId();
  const bodyId = useId();

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      returnTo.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
      returnTo.current?.focus();
      returnTo.current = null;
    }
  }, [open]);

  return (
    <dialog
      ref={ref}
      className={wide ? "app-dialog wide" : "app-dialog"}
      aria-labelledby={titleId}
      aria-describedby={bodyId}
      onCancel={(event) => {
        // Escape: the parent decides, so the open prop stays the single source of truth.
        event.preventDefault();
        onClose?.();
      }}
    >
      <div className="app-dialog-head">
        <h2 id={titleId} className="app-dialog-title">
          {title}
        </h2>
        {onClose && (
          <button
            type="button"
            className="bare app-dialog-close"
            aria-label={t("app.dismiss")}
            onClick={onClose}
          >
            <IconX />
          </button>
        )}
      </div>
      <div id={bodyId} className="app-dialog-body">
        {children}
      </div>
      <div className="app-dialog-actions">{actions}</div>
    </dialog>
  );
}
