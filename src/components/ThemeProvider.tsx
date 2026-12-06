"use client";

import { useRouter } from "next/navigation";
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
import { useToast } from "@/components/ToastProvider";
import {
  applyThemeToDom,
  isValidThemeAccent,
  isValidThemeMode,
} from "@/lib/theme";
import type { ThemeAccent, ThemeMode } from "@/lib/types";

const GUEST_SCHEME_STORAGE_KEY = "color-scheme";
const GUEST_ACCENT_STORAGE_KEY = "wishdeck-accent";

interface ThemeContextValue {
  mode: ThemeMode;
  accent: ThemeAccent;
  systemScheme: "light" | "dark";
  isAuthenticated: boolean;
  setMode: (next: ThemeMode) => void;
  setAccent: (next: ThemeAccent) => void;
  syncAccountTheme: (mode: ThemeMode, accent: ThemeAccent) => void;
  resetGuestTheme: () => void;
}

const ThemeContext = createContext<ThemeContextValue>({
  mode: "system",
  accent: "cobalt",
  systemScheme: "light",
  isAuthenticated: false,
  setMode: () => {},
  setAccent: () => {},
  syncAccountTheme: () => {},
  resetGuestTheme: () => {},
});

export function useTheme() {
  return useContext(ThemeContext);
}

function readGuestScheme(): ThemeMode {
  try {
    const val = localStorage.getItem(GUEST_SCHEME_STORAGE_KEY);
    return val === "light" || val === "dark" ? val : "system";
  } catch {
    return "system";
  }
}

function readGuestAccent(): ThemeAccent {
  try {
    const val = localStorage.getItem(GUEST_ACCENT_STORAGE_KEY);
    return isValidThemeAccent(val) ? val : "cobalt";
  } catch {
    return "cobalt";
  }
}

interface ThemeProviderProps {
  initialMode: ThemeMode;
  initialAccent: ThemeAccent;
  isAuthenticated: boolean;
  children: ReactNode;
}

export function ThemeProvider({
  initialMode,
  initialAccent,
  isAuthenticated,
  children,
}: ThemeProviderProps) {
  const router = useRouter();
  const { toast } = useToast();

  const safeInitialMode: ThemeMode = isValidThemeMode(initialMode)
    ? initialMode
    : "system";
  const safeInitialAccent: ThemeAccent = isValidThemeAccent(initialAccent)
    ? initialAccent
    : "cobalt";

  const [mode, setModeState] = useState<ThemeMode>(safeInitialMode);
  const [accent, setAccentState] = useState<ThemeAccent>(safeInitialAccent);
  const [systemScheme, setSystemScheme] = useState<"light" | "dark">("light");

  const modeRef = useRef<ThemeMode>(safeInitialMode);
  const accentRef = useRef<ThemeAccent>(safeInitialAccent);
  const authOverrideRef = useRef<boolean | null>(null);
  const modeSeqRef = useRef(0);
  const accentSeqRef = useRef(0);
  const mountedRef = useRef(true);

  modeRef.current = mode;
  accentRef.current = accent;

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    setSystemScheme(mq.matches ? "dark" : "light");
    const onMqChange = (e: MediaQueryListEvent) => {
      setSystemScheme(e.matches ? "dark" : "light");
    };
    mq.addEventListener("change", onMqChange);
    return () => {
      mq.removeEventListener("change", onMqChange);
    };
  }, []);

  // Sync with server account props or guest localStorage whenever auth state changes
  useEffect(() => {
    authOverrideRef.current = null;
    if (isAuthenticated) {
      modeRef.current = safeInitialMode;
      accentRef.current = safeInitialAccent;
      setModeState(safeInitialMode);
      setAccentState(safeInitialAccent);
      applyThemeToDom(safeInitialMode, safeInitialAccent);
      return;
    }

    const guestMode = readGuestScheme();
    const guestAccent = readGuestAccent();
    modeRef.current = guestMode;
    accentRef.current = guestAccent;
    setModeState(guestMode);
    setAccentState(guestAccent);
    applyThemeToDom(guestMode, guestAccent);

    const onStorage = (e: StorageEvent) => {
      if (
        e.key === GUEST_SCHEME_STORAGE_KEY ||
        e.key === GUEST_ACCENT_STORAGE_KEY
      ) {
        const nextMode = readGuestScheme();
        const nextAccent = readGuestAccent();
        modeRef.current = nextMode;
        accentRef.current = nextAccent;
        setModeState(nextMode);
        setAccentState(nextAccent);
        applyThemeToDom(nextMode, nextAccent);
      }
    };
    window.addEventListener("storage", onStorage);
    return () => {
      window.removeEventListener("storage", onStorage);
    };
  }, [isAuthenticated, safeInitialMode, safeInitialAccent]);

  const setMode = useCallback(
    (next: ThemeMode) => {
      if (!isValidThemeMode(next)) return;
      const prev = modeRef.current;
      modeRef.current = next;
      setModeState(next);
      applyThemeToDom(next, accentRef.current);

      const effectiveAuth = authOverrideRef.current ?? isAuthenticated;
      if (!effectiveAuth) {
        try {
          if (next === "system") {
            localStorage.removeItem(GUEST_SCHEME_STORAGE_KEY);
          } else {
            localStorage.setItem(GUEST_SCHEME_STORAGE_KEY, next);
          }
        } catch {
          // Ignore storage errors
        }
        return;
      }

      const seq = ++modeSeqRef.current;
      void fetch("/api/account", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ themeMode: next }),
      })
        .then(async (res) => {
          if (!mountedRef.current || modeSeqRef.current !== seq) return;
          if (!res.ok) {
            modeRef.current = prev;
            setModeState(prev);
            applyThemeToDom(prev, accentRef.current);
            toast("Could not save theme mode to your account", "error");
            return;
          }
          router.refresh();
        })
        .catch(() => {
          if (!mountedRef.current || modeSeqRef.current !== seq) return;
          modeRef.current = prev;
          setModeState(prev);
          applyThemeToDom(prev, accentRef.current);
          toast("Could not save theme mode to your account", "error");
        });
    },
    [isAuthenticated, router, toast]
  );

  const setAccent = useCallback(
    (next: ThemeAccent) => {
      if (!isValidThemeAccent(next)) return;
      const prev = accentRef.current;
      accentRef.current = next;
      setAccentState(next);
      applyThemeToDom(modeRef.current, next);

      const effectiveAuth = authOverrideRef.current ?? isAuthenticated;
      if (!effectiveAuth) {
        try {
          if (next === "cobalt") {
            localStorage.removeItem(GUEST_ACCENT_STORAGE_KEY);
          } else {
            localStorage.setItem(GUEST_ACCENT_STORAGE_KEY, next);
          }
        } catch {
          // Ignore storage errors
        }
        return;
      }

      const seq = ++accentSeqRef.current;
      void fetch("/api/account", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ themeAccent: next }),
      })
        .then(async (res) => {
          if (!mountedRef.current || accentSeqRef.current !== seq) return;
          if (!res.ok) {
            accentRef.current = prev;
            setAccentState(prev);
            applyThemeToDom(modeRef.current, prev);
            toast("Could not save color theme to your account", "error");
            return;
          }
          router.refresh();
        })
        .catch(() => {
          if (!mountedRef.current || accentSeqRef.current !== seq) return;
          accentRef.current = prev;
          setAccentState(prev);
          applyThemeToDom(modeRef.current, prev);
          toast("Could not save color theme to your account", "error");
        });
    },
    [isAuthenticated, router, toast]
  );

  const syncAccountTheme = useCallback(
    (nextMode: ThemeMode, nextAccent: ThemeAccent) => {
      const safeMode = isValidThemeMode(nextMode) ? nextMode : "system";
      const safeAccent = isValidThemeAccent(nextAccent) ? nextAccent : "cobalt";
      authOverrideRef.current = true;
      modeRef.current = safeMode;
      accentRef.current = safeAccent;
      setModeState(safeMode);
      setAccentState(safeAccent);
      applyThemeToDom(safeMode, safeAccent);
    },
    []
  );

  const resetGuestTheme = useCallback(() => {
    authOverrideRef.current = false;
    const guestMode = readGuestScheme();
    const guestAccent = readGuestAccent();
    modeRef.current = guestMode;
    accentRef.current = guestAccent;
    setModeState(guestMode);
    setAccentState(guestAccent);
    applyThemeToDom(guestMode, guestAccent);
  }, []);

  const value = useMemo<ThemeContextValue>(
    () => ({
      mode,
      accent,
      systemScheme,
      isAuthenticated: authOverrideRef.current ?? isAuthenticated,
      setMode,
      setAccent,
      syncAccountTheme,
      resetGuestTheme,
    }),
    [
      mode,
      accent,
      systemScheme,
      isAuthenticated,
      setMode,
      setAccent,
      syncAccountTheme,
      resetGuestTheme,
    ]
  );

  return (
    <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>
  );
}
