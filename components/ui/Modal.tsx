"use client";

import {
  useEffect,
  useId,
  useRef,
  type ReactNode,
  type RefObject,
} from "react";
import Button from "./Button";
import styles from "./modal.module.css";

type ModalProps = {
  open: boolean;
  /**
   * Every dismissal path — ✕, Escape, backdrop click — calls this. One name for
   * one meaning: a modal that closed "differently" depending on how you closed
   * it is a lie about what happened.
   */
  onClose: () => void;
  /** Shown in the header AND used as the dialog's accessible name. */
  title: ReactNode;
  /** Accessible name for the ✕ (a modal has no visible "Close" text). */
  closeLabel: string;
  /**
   * Element focused once the dialog is open. Applied AFTER showModal(), because
   * a closed `<dialog>` is `display: none` and focus() on a display-none element
   * silently does nothing.
   */
  initialFocusRef?: RefObject<HTMLElement | null>;
  children: ReactNode;
};

/**
 * The shared modal shell — the first one in this codebase.
 *
 * Built on the native `<dialog>` element opened with `showModal()`, so the
 * browser owns the parts that are easy to get subtly wrong: focus trapping,
 * Escape, an inert background, top-layer rendering (this project has no z-index
 * scale, and a modal shouldn't invent one), and returning focus to whatever was
 * focused before it opened. Same trade as keeping native `<select>` semantics and
 * only restyling the widget — see components/ui/form-controls.module.css.
 *
 * What this component owns is only the React/element sync: an effect mirrors
 * `open` onto the element, `cancel` (Escape) is intercepted so the element never
 * closes behind React's back, and background scrolling is locked while it is
 * open (Chromium does NOT lock it for a modal dialog on its own).
 *
 * Note for future tests: jsdom does not implement `showModal()`, so this
 * primitive is verified in a real browser rather than in vitest.
 */
export default function Modal({
  open,
  onClose,
  title,
  closeLabel,
  initialFocusRef,
  children,
}: ModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  // Mirror React state onto the element. Guarded on both sides so a re-render
  // never calls showModal() twice (which throws InvalidStateError) or closes a
  // dialog that is already closed.
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      dialog.showModal();
      initialFocusRef?.current?.focus();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open, initialFocusRef]);

  // Background scrolling. Saved and restored rather than cleared, so a modal
  // opened over something that already set overflow doesn't eat that value.
  useEffect(() => {
    if (!open) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previous;
    };
  }, [open]);

  return (
    <dialog
      ref={dialogRef}
      className={styles.dialog}
      aria-labelledby={titleId}
      // Escape fires `cancel`. Let React close it (preventDefault) so state and
      // element can never disagree about whether the modal is open.
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      // Anything that closed the element some other way (a browser-native close
      // path) still has to leave React in sync.
      onClose={() => {
        if (open) onClose();
      }}
    >
      {/* The dim. A real <button> rather than a click handler on the dialog,
          because a click target with no keyboard path is a lint error AND a
          genuine accessibility gap. It is aria-hidden and out of the tab order
          on purpose: it duplicates the ✕ and Escape, and a second control
          announced as "Close" is noise. */}
      <button
        type="button"
        className={styles.scrim}
        aria-hidden="true"
        tabIndex={-1}
        onClick={onClose}
      />
      <div className={styles.frame}>
        <div className={styles.header}>
          <h2 className={styles.title} id={titleId}>
            {title}
          </h2>
          <Button
            variant="ghost"
            className={styles.close}
            onClick={onClose}
            aria-label={closeLabel}
            title={closeLabel}
          >
            ×
          </Button>
        </div>
        <div className={styles.body}>{children}</div>
      </div>
    </dialog>
  );
}
