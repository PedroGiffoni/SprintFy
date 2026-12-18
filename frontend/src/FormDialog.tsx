import { useEffect, useId, useRef, type ReactNode } from "react";
import { X } from "lucide-react";
import "./form-dialog.css";

export function FormDialog({ title, description, onDismiss, busy = false, wide = false, className = "", children }: {
  title: string;
  description?: string;
  onDismiss: () => void;
  busy?: boolean;
  wide?: boolean;
  className?: string;
  children: ReactNode;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const previous = useRef(document.activeElement);
  const titleId = useId();
  const descriptionId = useId();
  useEffect(() => {
    const element = dialog.current!;
    const trigger = previous.current;
    const overflow = document.body.style.overflow;
    element.showModal();
    element.querySelector<HTMLElement>('input:not([type="hidden"]):not(:disabled), textarea:not(:disabled), select:not(:disabled)')?.focus({ preventScroll: true });
    document.body.style.overflow = "hidden";
    return () => {
      element.close();
      document.body.style.overflow = overflow;
      if (trigger instanceof HTMLElement && trigger.isConnected) trigger.focus();
    };
  }, []);
  return <dialog
    ref={dialog}
    className={`profile-dialog form-dialog${wide ? " form-dialog-wide" : ""}${className ? ` ${className}` : ""}`}
    aria-labelledby={titleId}
    aria-describedby={description ? descriptionId : undefined}
    aria-busy={busy}
    onCancel={(event) => { if (event.target !== event.currentTarget) return; event.preventDefault(); if (!busy) onDismiss(); }}
    onKeyDown={(event) => {
      if (event.key !== "Tab") return;
      const controls = Array.from(event.currentTarget.querySelectorAll<HTMLElement>('button:not(:disabled), input:not(:disabled), textarea:not(:disabled), select:not(:disabled), a[href], [tabindex]:not([tabindex="-1"])'))
        .filter((element) => element.getClientRects().length > 0);
      const first = controls[0];
      const last = controls[controls.length - 1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
    }}
  >
    <div className="form-dialog-heading">
      <h2 id={titleId}>{title}</h2>
      <button type="button" className="icon-button" aria-label="Fechar formulário" disabled={busy} onClick={onDismiss}><X size={20} aria-hidden="true" /></button>
    </div>
    {description && <p id={descriptionId} className="form-dialog-description muted">{description}</p>}
    {children}
  </dialog>;
}
