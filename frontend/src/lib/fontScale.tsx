import { useEffect } from "react";
import { api } from "../api/client";
import { useAuth } from "./auth";

export type FontScale = "compact" | "normal" | "large";

export const FONT_SCALES: [FontScale, string][] = [
  ["compact", "Compact"],
  ["normal", "Standard"],
  ["large", "Large"],
];

/** Puts exactly one size class on <html>; "normal" is the unclassed default. */
export function applyFontScale(scale: FontScale, root: HTMLElement = document.documentElement) {
  root.classList.toggle("text-compact", scale === "compact");
  root.classList.toggle("text-large", scale === "large");
}

/** The size after `scale` in the Compact -> Standard -> Large cycle. */
export function nextFontScale(scale: FontScale): FontScale {
  const order = FONT_SCALES.map(([id]) => id);
  return order[(order.indexOf(scale) + 1) % order.length];
}

export function useFontScale() {
  const { user, refresh } = useAuth();
  const scale: FontScale = user?.font_scale ?? "normal";
  useEffect(() => { applyFontScale(scale); }, [scale]);
  async function setScale(next: FontScale) {
    if (next === scale) return;
    await api.put("/api/auth/me/font-scale", { font_scale: next });
    await refresh();
  }
  /** One-tap control: steps to the next size. */
  const cycle = () => setScale(nextFontScale(scale));
  return { scale, setScale, cycle, label: FONT_SCALES.find(([id]) => id === scale)![1] };
}
