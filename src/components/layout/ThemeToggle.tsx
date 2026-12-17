"use client";

import { useSyncExternalStore } from "react";
import { useTranslations } from "next-intl";
import { ControlIcon } from "@/components/brand/ControlIcon";
import { THEME_STORAGE_KEY } from "@/lib/theme";

export type ThemeMode = "light" | "dark";

const listeners = new Set<() => void>();

function emit() {
  for (const l of listeners) l();
}

function subscribe(cb: () => void) {
  listeners.add(cb);
  const onStorage = (e: StorageEvent) => {
    if (e.key === THEME_STORAGE_KEY) cb();
  };
  const mq = window.matchMedia("(prefers-color-scheme: dark)");
  const onMq = () => {
    const stored = window.localStorage.getItem(THEME_STORAGE_KEY);
    if (stored !== "light" && stored !== "dark") cb();
  };
  window.addEventListener("storage", onStorage);
  mq.addEventListener("change", onMq);
  return () => {
    listeners.delete(cb);
    window.removeEventListener("storage", onStorage);
    mq.removeEventListener("change", onMq);
  };
}

function readTheme(): ThemeMode {
  if (typeof window === "undefined") return "dark";
  const stored = window.localStorage.getItem(THEME_STORAGE_KEY);
  if (stored === "light" || stored === "dark") return stored;
  // V4: Noite é o default do produto — não segue o SO. A luz em movimento
  // precisa do fundo escuro para se ler; Papel fica a um clique.
  return "dark";
}

function applyTheme(theme: ThemeMode) {
  document.documentElement.setAttribute("data-theme", theme);
  document.documentElement.style.colorScheme = theme;
}

function setMode(next: ThemeMode) {
  window.localStorage.setItem(THEME_STORAGE_KEY, next);
  applyTheme(next);
  emit();
}

export function ThemeToggle() {
  const t = useTranslations("theme");
  // Server snapshot must match the bootstrap fallback in lib/theme.ts —
  // Noite (dark) is the default; a mismatch here breaks first paint.
  const theme = useSyncExternalStore(subscribe, readTheme, () => "dark");

  const next = theme === "dark" ? "light" : "dark";
  return (
    <button
      type="button"
      className="site-theme"
      title={t(next)}
      aria-label={t(next)}
      onClick={() => setMode(next)}
    >
      <ControlIcon name={next === "light" ? "sun" : "moon"} />
    </button>
  );
}
