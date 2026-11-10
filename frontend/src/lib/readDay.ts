// Compose the spoken day summary for "Read me the day". Plain warm sentences,
// built from data already on the screen — no server round-trip, no LLM.
import type { TodayData, Nudge } from "../api/types";
import { formatTime } from "./format";

export function composeDaySummary(data: TodayData, nudges: Nudge[], now: Date): string {
  const parts: string[] = [];
  const dateLine = now.toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" });
  parts.push(`Today is ${dateLine}.`);

  if (data.appointments.length === 0) {
    parts.push("There are no appointments today.");
  } else {
    parts.push(
      data.appointments.length === 1
        ? "There is one appointment today."
        : `There are ${data.appointments.length} appointments today.`,
    );
    for (const a of data.appointments) {
      let line = `At ${formatTime(a.start)}, ${a.title}`;
      if (a.location) line += ` at ${a.location}`;
      line += ".";
      if (a.needs_ride) {
        line += a.driver_name ? ` ${a.driver_name} is driving.` : " A ride is still needed.";
      }
      parts.push(line);
    }
  }

  const meds = nudges.filter((n) => n.kind === "meds_due");
  for (const m of meds) parts.push(`${m.title}. ${m.body}`);

  if (data.bills_due.length > 0) {
    parts.push(`${data.bills_due.length === 1 ? "One bill is" : `${data.bills_due.length} bills are`} due soon.`);
  }

  const nextBirthday = data.upcoming_birthdays[0];
  if (nextBirthday) {
    parts.push(
      nextBirthday.days_until === 0
        ? `It's ${nextBirthday.name}'s birthday today!`
        : `${nextBirthday.name}'s birthday is in ${nextBirthday.days_until} day${nextBirthday.days_until === 1 ? "" : "s"}.`,
    );
  }

  if (meds.length === 0 && data.appointments.length === 0) parts.push("Enjoy the calm.");
  return parts.join(" ");
}
