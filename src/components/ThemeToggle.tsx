"use client";

import { useEffect, useRef, useState } from "react";
import { Check, Monitor, Moon, Palette, Sun } from "lucide-react";
import { useTheme } from "@/components/ThemeProvider";
import { THEME_ACCENTS } from "@/lib/theme";
import type { ThemeMode } from "@/lib/types";

export { THEME_ACCENTS };

export function ThemeToggle() {
  const { mode, accent, systemScheme, setMode, setAccent } = useTheme();
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onDocClick);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onDocClick);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, []);

  return (
    <div ref={containerRef} className="relative z-50">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-haspopup="true"
        aria-label="Appearance & theme"
        title="Appearance & theme"
        className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-border bg-surface-2/60 px-2.5 text-fg transition hover:bg-surface-2"
      >
        <span
          className="theme-icon-sun items-center justify-center"
          aria-hidden="true"
        >
          <Sun className="h-4 w-4 text-amber-400" />
        </span>
        <span
          className="theme-icon-moon items-center justify-center"
          aria-hidden="true"
        >
          <Moon className="h-4 w-4 text-fg" />
        </span>
        <span
          className="h-2.5 w-2.5 rounded-full bg-accent"
          aria-hidden="true"
        />
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Appearance settings"
          className="absolute right-0 z-50 mt-2 w-64 rounded-2xl border border-border bg-surface p-3.5 shadow-xl"
        >
          <div className="space-y-3">
            <div>
              <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-muted">
                Mode
              </p>
              <div className="grid grid-cols-3 gap-1 rounded-xl border border-border bg-surface-2/60 p-1">
                {(
                  [
                    {
                      key: "device",
                      val: "system" as ThemeMode,
                      label: "Device",
                      title: `Match device (${systemScheme})`,
                      icon: Monitor,
                    },
                    {
                      key: "light",
                      val: "light" as ThemeMode,
                      label: "Light",
                      title: "Light mode",
                      icon: Sun,
                    },
                    {
                      key: "dark",
                      val: "dark" as ThemeMode,
                      label: "Dark",
                      title: "Dark mode",
                      icon: Moon,
                    },
                  ]
                ).map((opt) => {
                  const Icon = opt.icon;
                  const active = mode === opt.val;
                  return (
                    <button
                      key={opt.key}
                      type="button"
                      title={opt.title}
                      aria-pressed={active}
                      onClick={() => setMode(opt.val)}
                      className={`flex items-center justify-center gap-1 rounded-lg px-2 py-1.5 text-xs font-semibold transition ${
                        active
                          ? "bg-surface text-fg shadow-xs"
                          : "text-muted hover:text-fg"
                      }`}
                    >
                      <Icon className="h-3.5 w-3.5" />
                      <span>{opt.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <p className="mb-2 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-muted">
                <Palette className="h-3 w-3" />
                Color Theme
              </p>
              <div className="grid grid-cols-7 gap-1.5">
                {THEME_ACCENTS.map((item) => {
                  const active = accent === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      title={item.label}
                      aria-label={`${item.label} theme`}
                      aria-pressed={active}
                      onClick={() => setAccent(item.id)}
                      style={{ backgroundColor: item.swatchHex }}
                      className={`flex h-7 w-7 items-center justify-center rounded-full text-white transition hover:scale-105 ${
                        active ? "ring-2 ring-fg ring-offset-2 ring-offset-surface" : ""
                      }`}
                    >
                      {active && <Check className="h-3.5 w-3.5 stroke-[3]" />}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export function ThemeSettingsPicker() {
  const { mode, accent, systemScheme, setMode, setAccent } = useTheme();

  const modeOptions: Array<{
    key: string;
    value: ThemeMode;
    title: string;
    subtitle: string;
    icon: typeof Monitor;
  }> = [
    {
      key: "device",
      value: "system",
      title: "Device",
      subtitle: `Matches OS (${systemScheme})`,
      icon: Monitor,
    },
    {
      key: "light",
      value: "light",
      title: "Light",
      subtitle: "Crisp alabaster",
      icon: Sun,
    },
    {
      key: "dark",
      value: "dark",
      title: "Dark",
      subtitle: "Deep obsidian",
      icon: Moon,
    },
  ];

  return (
    <div className="space-y-5">
      <div>
        <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted">
          Light / Dark Mode
        </p>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          {modeOptions.map((opt) => {
            const Icon = opt.icon;
            const active = mode === opt.value;
            return (
              <button
                key={opt.key}
                type="button"
                onClick={() => setMode(opt.value)}
                aria-pressed={active}
                className={`flex items-center gap-3 rounded-xl border p-3.5 text-left transition ${
                  active
                    ? "border-accent bg-accent-soft/60 text-fg ring-1 ring-accent"
                    : "border-border bg-surface hover:bg-surface-2/60"
                }`}
              >
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-surface-2 text-fg">
                  <Icon className="h-4 w-4" />
                </span>
                <span>
                  <span className="block text-sm font-semibold">{opt.title}</span>
                  <span className="block text-xs text-muted">{opt.subtitle}</span>
                </span>
              </button>
            );
          })}
        </div>
      </div>

      <div>
        <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted">
          Accent Color Theme
        </p>
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
          {THEME_ACCENTS.map((item) => {
            const active = accent === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setAccent(item.id)}
                aria-pressed={active}
                className={`flex items-center gap-2.5 rounded-xl border px-3 py-2.5 text-left text-xs font-semibold transition ${
                  active
                    ? "border-accent bg-accent-soft/60 text-fg ring-1 ring-accent"
                    : "border-border bg-surface text-fg hover:bg-surface-2/60"
                }`}
              >
                <span
                  style={{ backgroundColor: item.swatchHex }}
                  className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-white"
                >
                  {active && <Check className="h-3 w-3 stroke-[3]" />}
                </span>
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
