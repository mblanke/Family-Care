// Shared medication constants — one source for the pillbox slot names and
// per-cell quantity choices (previously duplicated across three components).

/** Slot key → friendly label, in day order. */
export const SLOTS: [string, string][] = [
  ["morning", "Breakfast"],
  ["noon", "Lunch"],
  ["evening", "Dinner"],
  ["bedtime", "Nighttime"],
];

export const SLOT_LABEL: Record<string, string> = Object.fromEntries(SLOTS);

/** Per-cell quantity choices (value → label). Halves cover the common "½ tablet". */
export const QTY_OPTIONS: [string, string][] = [
  ["0", "–"], ["0.5", "½"], ["1", "1"], ["1.5", "1½"], ["2", "2"], ["3", "3"],
];

export function fmtQty(n: number): string {
  if (!n) return "0";
  const whole = Math.floor(n);
  const half = n - whole >= 0.5;
  return `${whole || ""}${half ? "½" : ""}` || "0";
}
