import { X } from "lucide-react";
import type { ReactNode } from "react";

type SheetDoneAction = {
  /** Short label for the navigation bar, such as "Save", "Add" or "Done". */
  label: string;
  /** Id of the form to submit. Without it, the button calls `onClick`. */
  form?: string;
  onClick?: () => void;
  disabled?: boolean;
};

/**
 * Heading for an edit or add dialog.
 *
 * On phones it becomes an iOS sheet navigation bar: Cancel on the leading side,
 * the title in the middle and the confirm action on the trailing side. The
 * dialog's bottom action row is then hidden (mark it `sheet-desktop-only`).
 * On larger screens it keeps the title, description and close button, with the
 * actions at the bottom, as macOS sheets do. The two sets of buttons are never
 * visible at the same time, so assistive technology only meets one of them.
 */
export function SheetHeader({
  titleId,
  title,
  description,
  descriptionId,
  onCancel,
  cancelDisabled = false,
  cancelLabel = "Cancel",
  closeLabel = "Close",
  done,
}: {
  titleId: string;
  title: ReactNode;
  description?: ReactNode;
  descriptionId?: string;
  onCancel: () => void;
  cancelDisabled?: boolean;
  cancelLabel?: string;
  closeLabel?: string;
  done?: SheetDoneAction;
}) {
  return (
    <div className="modal-heading sheet-heading">
      <button type="button" className="sheet-nav-button sheet-nav-cancel" disabled={cancelDisabled} onClick={onCancel}>{cancelLabel}</button>
      <div className="sheet-heading-copy">
        <h2 id={titleId}>{title}</h2>
        {description ? <p id={descriptionId}>{description}</p> : null}
      </div>
      {done
        ? <button type={done.form ? "submit" : "button"} form={done.form} className="sheet-nav-button sheet-nav-done" disabled={done.disabled} onClick={done.onClick}>{done.label}</button>
        : <span className="sheet-nav-spacer" aria-hidden="true" />}
      <button type="button" className="icon-button sheet-close" disabled={cancelDisabled} onClick={onCancel} aria-label={closeLabel}><X size={18} /></button>
    </div>
  );
}
