// The one dialog shell (About, diagnostics, recovery, save conflict). MUI Dialog gives focus
// trapping, Escape to close, and focus return to the trigger; the look comes from the CSS tokens.
import Dialog from "@mui/material/Dialog";
import { type ReactNode, useId } from "react";

export function AppDialog({
  open,
  onClose,
  title,
  children,
  actions,
  wide = false,
}: {
  open: boolean;
  /** Escape and a click on the backdrop call this; omit it for a choice that must be answered. */
  onClose?: () => void;
  title: ReactNode;
  children: ReactNode;
  actions: ReactNode;
  wide?: boolean;
}) {
  const titleId = useId();
  const bodyId = useId();
  return (
    <Dialog
      open={open}
      onClose={onClose ? () => onClose() : undefined}
      disableEscapeKeyDown={!onClose}
      maxWidth={wide ? "sm" : "xs"}
      fullWidth
      aria-labelledby={titleId}
      aria-describedby={bodyId}
      slotProps={{ paper: { className: "app-dialog" }, backdrop: { className: "app-dialog-backdrop" } }}
    >
      <h2 id={titleId} className="app-dialog-title">
        {title}
      </h2>
      <div id={bodyId} className="app-dialog-body">
        {children}
      </div>
      <div className="app-dialog-actions">{actions}</div>
    </Dialog>
  );
}
