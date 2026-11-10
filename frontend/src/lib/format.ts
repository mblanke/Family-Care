// lib/format.ts — server sends naive-local ISO; render without re-zoning
export function formatTime(iso: string): string {
  const [, hms] = iso.split("T");
  const [h, m] = hms.split(":").map(Number);
  const ampm = h >= 12 ? "pm" : "am";
  const h12 = ((h + 11) % 12) + 1;
  return `${h12}:${String(m).padStart(2, "0")} ${ampm}`;
}
export function formatDay(iso: string): string {
  const d = new Date(iso + (iso.length === 10 ? "T00:00:00" : ""));
  return d.toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" });
}
export function formatRelative(iso: string, now: Date = new Date()): string {
  const then = new Date(iso.length === 10 ? iso + "T00:00:00" : iso);
  const min = Math.round((now.getTime() - then.getTime()) / 60000);
  if (min < 1) return "just now";
  if (min < 60) return `${min} min ago`;
  const hr = Math.round(min / 60);
  if (hr < 24) return `${hr} hour${hr === 1 ? "" : "s"} ago`;
  const day = Math.round(hr / 24);
  return `${day} day${day === 1 ? "" : "s"} ago`;
}
export function formatCountdown(iso: string, now: Date = new Date()): string {
  const min = Math.round((new Date(iso).getTime() - now.getTime()) / 60000);
  if (min < 0) return `${Math.abs(min)} min ago`;
  if (min === 0) return "starting now";
  if (min < 60) return `in ${min} min`;
  const hr = Math.floor(min / 60), rem = min % 60;
  return rem ? `in ${hr} hr ${rem} min` : `in ${hr} hr`;
}
/** "June 1, 2026" — for history entries and readings. Accepts a date or a date-time. */
export function formatDate(iso: string): string {
  const d = new Date(iso.length === 10 ? iso + "T00:00:00" : iso);
  return d.toLocaleDateString(undefined, { month: "long", day: "numeric", year: "numeric" });
}
/** "September 24, 8:10 am" — a reading's timestamp without the year. */
export function formatDateTime(iso: string): string {
  const d = new Date(iso);
  const day = d.toLocaleDateString(undefined, { month: "long", day: "numeric" });
  return `${day}, ${formatTime(iso)}`;
}
/** "tomorrow", "in 3 days", "today" — for the Coming up list. */
export function formatDaysUntil(days: number): string {
  if (days === 0) return "today";
  if (days === 1) return "tomorrow";
  return `in ${days} days`;
}
