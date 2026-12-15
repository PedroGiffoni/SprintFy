import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { CheckCircle2, X } from "lucide-react";
import "./operation-success.css";

export function OperationSuccess({ onDismiss }: { onDismiss: () => void }) {
  const card = useRef<HTMLDivElement>(null);
  const dismiss = useRef(onDismiss);
  useEffect(() => { dismiss.current = onDismiss; }, [onDismiss]);
  useEffect(() => {
    const element = card.current!;
    // A nonmodal popover remains above dialogs without moving keyboard focus.
    element.showPopover?.();
    const outside = (event: PointerEvent) => {
      if (event.target instanceof Node && !element.contains(event.target)) dismiss.current();
    };
    const timer = window.setTimeout(() => dismiss.current(), 3_000);
    document.addEventListener("pointerdown", outside, true);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("pointerdown", outside, true);
      if (element.hidePopover && element.matches(":popover-open")) element.hidePopover();
    };
  }, []);
  return createPortal(
    <div ref={card} popover="manual" className="operation-success" role="status" aria-live="polite" aria-atomic="true">
      <CheckCircle2 className="operation-success-icon" size={32} aria-hidden="true" />
      <strong>Operação realizada.</strong>
      <button type="button" className="operation-success-close" aria-label="Fechar aviso" onClick={onDismiss}>
        <X size={20} aria-hidden="true" />
      </button>
    </div>,
    document.body,
  );
}
