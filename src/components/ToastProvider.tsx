"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { CheckCircle2, AlertCircle, Info, X } from "lucide-react";

type ToastKind = "success" | "error" | "info";

interface ToastItem {
  id: number;
  message: string;
  kind: ToastKind;
}

interface ToastContextValue {
  toast: (message: string, kind?: ToastKind) => void;
}

interface ModalDialogHostValue {
  registerModalDialog: (dialog: HTMLDialogElement) => void;
  unregisterModalDialog: (dialog: HTMLDialogElement) => void;
}

interface ToastTimerState {
  timerId: ReturnType<typeof setTimeout> | null;
  remainingMs: number;
  startedAt: number;
  paused: boolean;
}

const DEFAULT_DURATION_MS: Record<ToastKind, number> = {
  success: 4200,
  info: 4200,
  error: 6000,
};

const RESUME_MIN_MS = 1800;

const ToastContext = createContext<ToastContextValue>({
  toast: () => {},
});

const ModalDialogHostContext = createContext<ModalDialogHostValue>({
  registerModalDialog: () => {},
  unregisterModalDialog: () => {},
});

export function useToast() {
  return useContext(ToastContext);
}

export function useModalDialogHost() {
  return useContext(ModalDialogHostContext);
}

let nextToastId = 1;

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [activeModal, setActiveModal] = useState<HTMLDialogElement | null>(
    null
  );
  const timersRef = useRef<Map<number, ToastTimerState>>(new Map());
  const modalStackRef = useRef<HTMLDialogElement[]>([]);
  const popoverRef = useRef<HTMLDivElement>(null);
  const lastPromotedRef = useRef<string>("");

  const refreshActiveModal = useCallback(() => {
    modalStackRef.current = modalStackRef.current.filter(
      (d) => d.isConnected && d.open
    );
    const top =
      modalStackRef.current[modalStackRef.current.length - 1] ?? null;
    setActiveModal((prev) => (prev === top ? prev : top));
  }, []);

  const registerModalDialog = useCallback(
    (dialog: HTMLDialogElement) => {
      modalStackRef.current = modalStackRef.current.filter(
        (d) => d !== dialog
      );
      modalStackRef.current.push(dialog);
      refreshActiveModal();
    },
    [refreshActiveModal]
  );

  const unregisterModalDialog = useCallback(
    (dialog: HTMLDialogElement) => {
      const next = modalStackRef.current.filter((d) => d !== dialog);
      if (next.length !== modalStackRef.current.length) {
        modalStackRef.current = next;
        refreshActiveModal();
      }
    },
    [refreshActiveModal]
  );

  useEffect(() => {
    const timers = timersRef.current;
    return () => {
      for (const state of timers.values()) {
        if (state.timerId !== null) {
          clearTimeout(state.timerId);
        }
      }
      timers.clear();
    };
  }, []);

  const clearTimer = useCallback((id: number) => {
    const existing = timersRef.current.get(id);
    if (existing?.timerId !== null && existing?.timerId !== undefined) {
      clearTimeout(existing.timerId);
    }
    timersRef.current.delete(id);
  }, []);

  const dismiss = useCallback(
    (id: number) => {
      clearTimer(id);
      setToasts((prev) => prev.filter((t) => t.id !== id));
    },
    [clearTimer]
  );

  const scheduleDismiss = useCallback(
    (id: number, delayMs: number) => {
      const existing = timersRef.current.get(id);
      if (existing?.timerId !== null && existing?.timerId !== undefined) {
        clearTimeout(existing.timerId);
      }
      const timerId = setTimeout(() => {
        dismiss(id);
      }, delayMs);
      timersRef.current.set(id, {
        timerId,
        remainingMs: delayMs,
        startedAt: Date.now(),
        paused: false,
      });
    },
    [dismiss]
  );

  const pauseTimer = useCallback((id: number) => {
    const state = timersRef.current.get(id);
    if (!state || state.paused) return;
    if (state.timerId !== null) {
      clearTimeout(state.timerId);
    }
    const elapsed = Date.now() - state.startedAt;
    state.timerId = null;
    state.remainingMs = Math.max(RESUME_MIN_MS, state.remainingMs - elapsed);
    state.paused = true;
  }, []);

  const resumeTimer = useCallback(
    (id: number) => {
      const state = timersRef.current.get(id);
      if (!state || !state.paused) return;
      scheduleDismiss(id, Math.max(RESUME_MIN_MS, state.remainingMs));
    },
    [scheduleDismiss]
  );

  const toast = useCallback(
    (message: string, kind: ToastKind = "info") => {
      const id = nextToastId++;
      setToasts((prev) => {
        const next = [...prev, { id, message, kind }];
        if (next.length > 4) {
          for (const dropped of next.slice(0, next.length - 4)) {
            clearTimer(dropped.id);
          }
          return next.slice(-4);
        }
        return next;
      });
      scheduleDismiss(id, DEFAULT_DURATION_MS[kind]);
    },
    [clearTimer, scheduleDismiss]
  );

  const portalHost =
    activeModal && activeModal.isConnected && activeModal.open
      ? activeModal
      : null;

  useLayoutEffect(() => {
    const el = popoverRef.current;
    if (!el) return;
    if (
      typeof el.showPopover !== "function" ||
      typeof el.hidePopover !== "function"
    ) {
      return;
    }

    if (toasts.length === 0) {
      lastPromotedRef.current = "";
      try {
        if (el.matches(":popover-open")) {
          el.hidePopover();
        }
      } catch {
        // Ignore popover close errors during unmount
      }
      return;
    }

    const latestId = toasts[toasts.length - 1]?.id ?? 0;
    const hostIdx = portalHost ? modalStackRef.current.indexOf(portalHost) : -1;
    const promotionKey = `${hostIdx}:${latestId}`;

    try {
      const isOpen = el.matches(":popover-open");
      if (!isOpen) {
        el.showPopover();
        lastPromotedRef.current = promotionKey;
      } else if (lastPromotedRef.current !== promotionKey) {
        el.hidePopover();
        el.showPopover();
        lastPromotedRef.current = promotionKey;
      }
    } catch {
      // Ignore transient popover state errors while dialog transitions
    }
  }, [portalHost, toasts]);

  const toastValue = useMemo(() => ({ toast }), [toast]);
  const modalHostValue = useMemo(
    () => ({ registerModalDialog, unregisterModalDialog }),
    [registerModalDialog, unregisterModalDialog]
  );

  const latestToast = toasts[toasts.length - 1] ?? null;

  const toastOverlay = (
    <>
      <div className="sr-only" aria-live="polite" aria-atomic="true">
        {latestToast ? latestToast.message : ""}
      </div>
      <div
        ref={popoverRef}
        popover="manual"
        role="region"
        aria-label="Notifications"
        data-has-toasts={toasts.length > 0 ? "true" : "false"}
        className="toast-popover"
      >
        {toasts.map((t) => (
          <div
            key={t.id}
            role="status"
            onMouseEnter={() => pauseTimer(t.id)}
            onMouseLeave={() => resumeTimer(t.id)}
            onFocus={() => pauseTimer(t.id)}
            onBlur={(e) => {
              if (!e.currentTarget.contains(e.relatedTarget)) {
                resumeTimer(t.id);
              }
            }}
            className="pointer-events-auto flex max-w-sm items-center gap-2.5 rounded-xl border border-border bg-surface px-4 py-3 text-sm font-medium text-fg shadow-xl"
          >
            {t.kind === "success" && (
              <CheckCircle2 className="h-4 w-4 shrink-0 text-purchased" />
            )}
            {t.kind === "error" && (
              <AlertCircle className="h-4 w-4 shrink-0 text-danger" />
            )}
            {t.kind === "info" && (
              <Info className="h-4 w-4 shrink-0 text-accent" />
            )}
            <span className="flex-1 whitespace-pre-wrap">{t.message}</span>
            <button
              type="button"
              onClick={() => dismiss(t.id)}
              aria-label="Dismiss notification"
              className="rounded-md p-1 text-muted hover:bg-surface-2 hover:text-fg"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        ))}
      </div>
    </>
  );

  return (
    <ToastContext.Provider value={toastValue}>
      <ModalDialogHostContext.Provider value={modalHostValue}>
        {children}
        {portalHost ? createPortal(toastOverlay, portalHost) : toastOverlay}
      </ModalDialogHostContext.Provider>
    </ToastContext.Provider>
  );
}
