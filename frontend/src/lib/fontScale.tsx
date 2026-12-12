import { useEffect, useState } from "react";
import { api } from "../api/client";
import { notify } from "./toast";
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

/** Sizes a role may pick. Parents never get Compact (46px targets, 12px root). */
export function scalesFor(role: string | undefined): [FontScale, string][] {
  return role === "parent" ? FONT_SCALES.filter(([id]) => id !== "compact") : FONT_SCALES;
}

export function useFontScale() {
  const { user, refresh } = useAuth();
  const options = scalesFor(user?.role);
  const stored: FontScale = user?.font_scale ?? "normal";
  // A parent account stored as compact (old setting) reads as Standard.
  const server: FontScale = options.some(([id]) => id === stored) ? stored : "normal";
  // Optimistic: the page resizes on tap; a failed save puts it back.
  const [pending, setPending] = useState<FontScale | null>(null);
  const scale = pending ?? server;
  useEffect(() => { applyFontScale(scale); }, [scale]);

  async function setScale(next: FontScale) {
    if (next === scale) return;
    setPending(next);
    try {
      await api.put("/api/auth/me/font-scale", { font_scale: next });
      await refresh();
    } catch {
      notify.error(new Error("Couldn't change the text size — try again"));
    } finally {
      setPending(null);
    }
  }
  return { scale, setScale, options, label: FONT_SCALES.find(([id]) => id === scale)![1] };
}
