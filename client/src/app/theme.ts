import { useSyncExternalStore } from "react";

/** "system" = theo cài đặt của hệ điều hành (không đặt thuộc tính data-theme). */
export type ThemeChoice = "system" | "light" | "dark";

const KEY = "lg-theme"; // cùng khóa với public/theme-init.js
const listeners = new Set<() => void>();

function read(): ThemeChoice {
  try {
    const value = localStorage.getItem(KEY);
    return value === "light" || value === "dark" ? value : "system";
  } catch {
    return "system";
  }
}

let current: ThemeChoice = read();

function apply(): void {
  const el = document.documentElement;
  if (current === "system") el.removeAttribute("data-theme");
  else el.setAttribute("data-theme", current);
}

export function setTheme(next: ThemeChoice): void {
  current = next;
  try {
    if (next === "system") localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, next);
  } catch {
    /* localStorage bị chặn: vẫn đổi được trong phiên này */
  }
  apply();
  listeners.forEach(l => l());
}

const subscribe = (cb: () => void) => {
  listeners.add(cb);
  return () => void listeners.delete(cb);
};

export function useTheme(): readonly [ThemeChoice, (t: ThemeChoice) => void] {
  const choice = useSyncExternalStore(subscribe, () => current, () => "system" as ThemeChoice);
  return [choice, setTheme] as const;
}

export const THEME_LABELS: Record<ThemeChoice, string> = { system: "Theo thiết bị", light: "Sáng", dark: "Tối" };
