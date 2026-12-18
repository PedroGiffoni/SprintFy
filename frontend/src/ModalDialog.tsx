import { useEffect, useId, useRef, useState, type CSSProperties, type ReactNode } from "react";

export function ModalDialog({
  open = true,
  ariaLabel,
  ariaLabelledBy,
  className = "",
  style,
  busy = false,
  onRequestClose,
  focusKey,
  children,
}: {
  open?: boolean;
  ariaLabel?: string;
  ariaLabelledBy?: string;
  className?: string;
  style?: CSSProperties;
  busy?: boolean;
  onRequestClose: () => void;
  focusKey?: string | number;
  children: ReactNode;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const requestCloseRef = useRef(onRequestClose);
  const mouseDownOutsideRef = useRef(false);
  requestCloseRef.current = onRequestClose;

  useEffect(() => {
    const el = dialogRef.current;
    if (!el || !open) return;
    const previous = document.activeElement;
    const prevOverflow = document.body.style.overflow;
    if (!el.open) {
      if (typeof el.showModal === "function") el.showModal();
      else el.setAttribute("open", "");
    }
    document.body.style.overflow = "hidden";
    return () => {
      if (el.open) {
        if (typeof el.close === "function") el.close();
        else el.removeAttribute("open");
      }
      document.body.style.overflow = prevOverflow;
      if (previous instanceof HTMLElement && previous.isConnected) {
        previous.focus();
      }
    };
  }, [open]);

  useEffect(() => {
    if (!open || focusKey === undefined) return;
    const el = dialogRef.current;
    if (!el) return;
    const target =
      el.querySelector<HTMLElement>("[data-modal-initial-focus]") ??
      el.querySelector<HTMLElement>(
        'input:not([type="hidden"]):not(:disabled), textarea:not(:disabled), select:not(:disabled), button:not(:disabled)',
      );
    target?.focus({ preventScroll: true });
  }, [open, focusKey]);

  if (!open) return null;

  return (
    <dialog
      ref={dialogRef}
      className={className}
      style={style}
      aria-label={ariaLabel}
      aria-labelledby={ariaLabelledBy}
      aria-modal="true"
      aria-busy={busy}
      onCancel={(event) => {
        if (event.target !== event.currentTarget) return;
        event.preventDefault();
        if (!busy) requestCloseRef.current();
      }}
      onMouseDown={(event) => {
        if (event.target !== event.currentTarget) {
          mouseDownOutsideRef.current = false;
          return;
        }
        const bounds = event.currentTarget.getBoundingClientRect();
        const hasLayout = bounds.width > 0 || bounds.height > 0;
        mouseDownOutsideRef.current = hasLayout
          ? event.clientX < bounds.left ||
            event.clientX > bounds.right ||
            event.clientY < bounds.top ||
            event.clientY > bounds.bottom
          : true;
      }}
      onClick={(event) => {
        if (!mouseDownOutsideRef.current || event.target !== event.currentTarget || busy) {
          mouseDownOutsideRef.current = false;
          return;
        }
        mouseDownOutsideRef.current = false;
        const bounds = event.currentTarget.getBoundingClientRect();
        const hasLayout = bounds.width > 0 || bounds.height > 0;
        if (
          hasLayout &&
          event.clientX >= bounds.left &&
          event.clientX <= bounds.right &&
          event.clientY >= bounds.top &&
          event.clientY <= bounds.bottom
        ) {
          return;
        }
        requestCloseRef.current();
      }}
      onKeyDown={(event) => {
        if (event.key !== "Tab") return;
        const controls = Array.from(
          event.currentTarget.querySelectorAll<HTMLElement>(
            'button:not(:disabled), input:not(:disabled):not([type="hidden"]), textarea:not(:disabled), select:not(:disabled), a[href], [tabindex]:not([tabindex="-1"])',
          ),
        ).filter((item) => item.getClientRects().length > 0);
        const first = controls[0];
        const last = controls[controls.length - 1];
        if (!first || !last) return;
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      }}
    >
      {children}
    </dialog>
  );
}

export function PromptDialog({
  open,
  eyebrow = "CONFIRMAÇÃO",
  title,
  description,
  fieldLabel,
  initialValue = "",
  placeholder = "",
  confirmLabel = "Confirmar",
  required = true,
  maxLength = 1000,
  onConfirm,
  onCancel,
}: {
  open: boolean;
  eyebrow?: string;
  title: string;
  description?: string;
  fieldLabel: string;
  initialValue?: string;
  placeholder?: string;
  confirmLabel?: string;
  required?: boolean;
  maxLength?: number;
  onConfirm: (value: string) => void;
  onCancel: () => void;
}) {
  const [draft, setDraft] = useState(initialValue);
  const titleId = useId();

  useEffect(() => {
    if (open) setDraft(initialValue);
  }, [open, initialValue]);

  return (
    <ModalDialog
      open={open}
      ariaLabelledBy={titleId}
      focusKey={open ? titleId : undefined}
      className="resolution-dialog panel"
      onRequestClose={onCancel}
    >
      <span className="eyebrow">{eyebrow}</span>
      <h2 id={titleId}>{title}</h2>
      {description && <p>{description}</p>}
      <label style={{ display: "grid", gap: 6 }}>
        <span>{fieldLabel}</span>
        <textarea
          rows={3}
          maxLength={maxLength}
          placeholder={placeholder}
          value={draft}
          data-modal-initial-focus
          onChange={(e) => setDraft(e.target.value)}
        />
      </label>
      <div className="actions">
        <button type="button" onClick={onCancel}>
          Cancelar
        </button>
        <button
          type="button"
          className="primary"
          disabled={required && !draft.trim()}
          onClick={() => onConfirm(draft.trim())}
        >
          {confirmLabel}
        </button>
      </div>
    </ModalDialog>
  );
}
