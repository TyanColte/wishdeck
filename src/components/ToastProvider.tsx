"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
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

const ToastContext = createContext<ToastContextValue>({
  toast: () => {},
});

export function useToast() {
  return useContext(ToastContext);
}

let nextToastId = 1;

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const timersRef = useRef<Map<number, ReturnType<typeof setTimeout>>>(new Map());

  useEffect(() => {
    const timers = timersRef.current;
    return () => {
      for (const timer of timers.values()) {
        clearTimeout(timer);
      }
      timers.clear();
    };
  }, []);

  const dismiss = useCallback((id: number) => {
    const timer = timersRef.current.get(id);
    if (timer !== undefined) {
      clearTimeout(timer);
      timersRef.current.delete(id);
    }
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const toast = useCallback(
    (message: string, kind: ToastKind = "info") => {
      const id = nextToastId++;
      setToasts((prev) => {
        const next = [...prev, { id, message, kind }];
        if (next.length > 4) {
          for (const dropped of next.slice(0, next.length - 4)) {
            const oldTimer = timersRef.current.get(dropped.id);
            if (oldTimer !== undefined) {
              clearTimeout(oldTimer);
              timersRef.current.delete(dropped.id);
            }
          }
          return next.slice(-4);
        }
        return next;
      });
      const timer = setTimeout(() => {
        timersRef.current.delete(id);
        dismiss(id);
      }, 4200);
      timersRef.current.set(id, timer);
    },
    [dismiss]
  );

  const value = useMemo(() => ({ toast }), [toast]);

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div
        aria-live="polite"
        className="pointer-events-none fixed right-4 bottom-4 left-4 z-50 flex flex-col items-end gap-2 sm:left-auto"
      >
        {toasts.map((t) => (
          <div
            key={t.id}
            role="status"
            className="pointer-events-auto flex max-w-sm items-center gap-2.5 rounded-xl border border-border bg-surface px-4 py-3 text-sm font-medium text-fg shadow-lg"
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
    </ToastContext.Provider>
  );
}
