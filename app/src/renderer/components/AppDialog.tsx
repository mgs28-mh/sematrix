// The one dialog shell (About, diagnostics, recovery, save conflict, new project, delete variant).
// A native <dialog> opened with showModal(): the rest of the app is inert, so focus stays inside;
// Escape closes it (when closing is allowed); focus goes back to whatever opened it.
import { type ReactNode, useEffect, useId, useRef } from "react";

export function AppDialog({
  open,
  onClose,
  title,
  children,
  actions,
  wide = false,
}: {
  open: boolean;
  /** Escape and a click outside call this; omit it for a choice that must be answered. */
  onClose?: () => void;
  title: ReactNode;
  children: ReactNode;
  actions: ReactNode;
  wide?: boolean;
}) {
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
      onClick={(event) => {
        // A click on the backdrop lands on the <dialog> element itself, not on its content.
        if (event.target === event.currentTarget) onClose?.();
      }}
    >
      <div className="app-dialog-inner">
        <h2 id={titleId} className="app-dialog-title">
          {title}
        </h2>
        <div id={bodyId} className="app-dialog-body">
          {children}
        </div>
        <div className="app-dialog-actions">{actions}</div>
      </div>
    </dialog>
  );
}
