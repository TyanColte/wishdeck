"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { X } from "lucide-react";
import { useModalDialogHost } from "@/components/ToastProvider";

interface ModalDialogProps {
  open: boolean;
  onClose: () => void;
  titleId: string;
  title: string;
  subtitle?: string;
  children: ReactNode;
  maxWidthClass?: string;
}

export function ModalDialog({
  open,
  onClose,
  titleId,
  title,
  subtitle,
  children,
  maxWidthClass = "w-full max-w-lg",
}: ModalDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const { registerModalDialog, unregisterModalDialog } = useModalDialogHost();

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open) {
      if (!dialog.open) {
        dialog.showModal();
      }
      registerModalDialog(dialog);
      return () => {
        unregisterModalDialog(dialog);
      };
    }

    unregisterModalDialog(dialog);
    if (dialog.open) {
      dialog.close();
    }
  }, [open, registerModalDialog, unregisterModalDialog]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    const handleClose = () => {
      dialog.returnValue = "";
      unregisterModalDialog(dialog);
      onCloseRef.current();
    };

    // Fallback click-outside dismiss for browsers without closedby="any" (e.g., Safari)
    let pressedOutside = false;
    const isOutside = (e: PointerEvent) => {
      if (
        e.target instanceof Node &&
        e.target !== dialog &&
        dialog.contains(e.target)
      ) {
        return false;
      }
      const r = dialog.getBoundingClientRect();
      return (
        e.clientX < r.left ||
        e.clientX > r.right ||
        e.clientY < r.top ||
        e.clientY > r.bottom
      );
    };

    const handlePointerDown = (e: PointerEvent) => {
      pressedOutside = isOutside(e);
    };
    const handlePointerUp = (e: PointerEvent) => {
      if (pressedOutside && isOutside(e) && dialog.open) {
        dialog.close();
      }
      pressedOutside = false;
    };

    dialog.addEventListener("close", handleClose);
    const supportsClosedBy = "closedBy" in HTMLDialogElement.prototype;
    if (!supportsClosedBy) {
      dialog.addEventListener("pointerdown", handlePointerDown);
      dialog.addEventListener("pointerup", handlePointerUp);
    }

    return () => {
      dialog.removeEventListener("close", handleClose);
      if (!supportsClosedBy) {
        dialog.removeEventListener("pointerdown", handlePointerDown);
        dialog.removeEventListener("pointerup", handlePointerUp);
      }
    };
  }, [unregisterModalDialog]);

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      closedby="any"
      className={maxWidthClass}
    >
      {open && (
        <>
          <div className="flex items-start justify-between gap-4 border-b border-border px-5 py-4">
            <div>
              <h1 id={titleId} className="text-lg font-semibold text-fg">
                {title}
              </h1>
              {subtitle && (
                <p className="mt-0.5 text-sm text-muted">{subtitle}</p>
              )}
            </div>
            <button
              type="button"
              onClick={() => dialogRef.current?.close()}
              aria-label="Close dialog"
              className="rounded-lg p-1.5 text-muted transition hover:bg-surface-2 hover:text-fg"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
          <div className="overflow-y-auto px-5 py-4">{children}</div>
        </>
      )}
    </dialog>
  );
}
