import { useSyncExternalStore } from "react";

const STORAGE_KEY = "postern-theme";

function getInitialDark(): boolean {
  if (typeof document === "undefined") return false;
  const stored = localStorage.getItem(STORAGE_KEY);
  if (stored) return stored === "dark";
  return document.documentElement.classList.contains("dark") ||
    window.matchMedia?.("(prefers-color-scheme: dark)").matches ||
    false;
}

let dark = getInitialDark();
const listeners = new Set<() => void>();

function applyTheme(next: boolean) {
  dark = next;
  document.documentElement.classList.toggle("dark", next);
  document.documentElement.style.colorScheme = next ? "dark" : "light";
  localStorage.setItem(STORAGE_KEY, next ? "dark" : "light");
  for (const listener of listeners) listener();
}

export function useTheme() {
  const value = useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => dark,
    () => dark
  );
  return { dark: value, toggle: () => applyTheme(!value) };
}
