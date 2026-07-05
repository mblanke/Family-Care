// Shared calendar helpers (previously duplicated across Bills, MonthView, Birthdays).

export const MONTH_NAMES = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

export function ordinal(n: number): string {
  const s = ["th", "st", "nd", "rd"];
  const v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
}

/** "20th" or "20th–25th" for a bill's due-day window. */
export function dueDayLabel(start: number, end: number | null | undefined): string {
  return end != null ? `${ordinal(start)}–${ordinal(end)}` : ordinal(start);
}
