// Today's pillbox: one big tappable button per scheduled time-of-day, showing whether
// that slot has been taken. This is the elderly-facing "✓ took it" affordance — tapping
// it both reassures (visible green check) and clears the matching "Needs attention" nudge.
import { Check } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { api } from "../api/client";
import { keys, useApiMutation } from "@/api/hooks";
import type { DayAdmin } from "../api/types";
import { Card } from "@/components/ui/card";
import { SLOT_LABEL } from "@/lib/med";
import { cn } from "@/lib/utils";

interface AdherenceDay {
  on: string; // ISO date
  due: number;
  taken: number;
}

/** Consecutive fully-taken days, counting back from the newest COMPLETE day.
 *  Today only counts once it's fully done — an in-progress day never breaks a streak. */
function computeStreak(days: AdherenceDay[]): number {
  let streak = 0;
  for (let i = days.length - 1; i >= 0; i--) {
    const d = days[i];
    if (d.due === 0) continue; // no scheduled meds that day — neutral
    if (d.taken >= d.due) streak++;
    else if (i === days.length - 1) continue; // today, still in progress
    else break;
  }
  return streak;
}

export function PillboxToday({ personId }: { personId: number }) {
  const { data } = useQuery({
    queryKey: keys.medAdmin(personId),
    queryFn: () => api.get<DayAdmin>(`/api/people/${personId}/med-admin`),
  });
  const { data: adherence } = useQuery({
    queryKey: keys.adherence(personId),
    queryFn: () => api.get<{ days: AdherenceDay[] }>(`/api/people/${personId}/med-adherence?days=7`),
  });

  // Marking changes the care feed (a met reminder disappears) and Today, so refresh both.
  // Optimistic: the check flips the instant it's tapped — reassurance shouldn't lag the network.
  const invalidate = [keys.medAdmin(personId), keys.careFeed, keys.today, keys.adherence(personId)];
  const setTaken = (old: DayAdmin, slot: string, taken: boolean): DayAdmin => ({
    ...old,
    slots: old.slots.map((s) => (s.slot === slot ? { ...s, taken } : s)),
  });
  const mark = useApiMutation<string, DayAdmin>(
    (slot) => api.post(`/api/people/${personId}/med-admin`, { slot }),
    { invalidate, optimistic: { key: keys.medAdmin(personId), update: (old, slot) => setTaken(old, slot, true) } },
  );
  const unmark = useApiMutation<string, DayAdmin>(
    (slot) => api.delete(`/api/people/${personId}/med-admin/${slot}`),
    { invalidate, optimistic: { key: keys.medAdmin(personId), update: (old, slot) => setTaken(old, slot, false) } },
  );

  const slots = data?.slots ?? [];
  const week = adherence?.days ?? [];
  if (slots.length === 0) return null; // nothing scheduled — no tracker, no clutter

  return (
    <Card className="flex flex-col gap-3 border-tint-med-border bg-tint-med p-5">
      <h3 className="font-display text-big font-bold">Today's pillbox</h3>
      <p className="text-base text-muted-foreground">Tap each one once you've taken it.</p>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {slots.map((s) => {
          // Deliberately NOT disabled while a request is in flight: the flip is
          // optimistic and the server mark/unmark endpoints are idempotent, so
          // a double-tap can't double-record.
          return (
            <button
              key={s.slot}
              onClick={() => (s.taken ? unmark.mutate(s.slot) : mark.mutate(s.slot))}
              aria-pressed={s.taken}
              aria-label={`${SLOT_LABEL[s.slot] ?? s.slot} pills${s.taken ? ", taken" : ", not yet taken"}`}
              className={cn(
                "flex min-h-[5rem] flex-col items-center justify-center gap-1 rounded-2xl border-2 p-3 font-semibold transition-colors",
                s.taken
                  ? "border-confirm bg-confirm/10 text-confirm"
                  : "border-border bg-card text-foreground hover:bg-accent",
              )}
            >
              <span className="grid h-9 w-9 place-content-center rounded-full border-2 border-current">
                {s.taken && <Check className="h-6 w-6" aria-hidden="true" />}
              </span>
              <span className="text-base">{SLOT_LABEL[s.slot] ?? s.slot}</span>
            </button>
          );
        })}
      </div>

      {/* Last-7-days strip + streak. Positive framing only: full days get a
          filled dot, other days stay neutral — encouragement, never shame. */}
      {week.some((d) => d.due > 0) && (
        <div className="flex flex-col gap-2 border-t-2 border-border pt-3">
          <div className="flex items-center gap-3" role="img" aria-label={weekSummary(week)}>
            {week.map((d) => {
              const full = d.due > 0 && d.taken >= d.due;
              const letter = "SMTWTFS"[isoWeekday(d.on)];
              return (
                <span key={d.on} className="flex flex-col items-center gap-1">
                  <span
                    className={cn(
                      "grid h-6 w-6 place-content-center rounded-full border-2",
                      full ? "border-confirm bg-confirm text-confirm-foreground" : "border-border",
                    )}
                  >
                    {full && <Check className="h-4 w-4" aria-hidden="true" />}
                  </span>
                  <span className="text-sm text-muted-foreground">{letter}</span>
                </span>
              );
            })}
          </div>
          {computeStreak(week) >= 2 && (
            <p className="text-base font-semibold text-confirm">
              {computeStreak(week)} days in a row — every pill taken.
            </p>
          )}
        </div>
      )}
    </Card>
  );
}

function isoWeekday(iso: string): number {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d).getDay(); // local, no timezone re-zoning of the ISO date
}

function weekSummary(days: AdherenceDay[]): string {
  const full = days.filter((d) => d.due > 0 && d.taken >= d.due).length;
  const active = days.filter((d) => d.due > 0).length;
  return `Pills fully taken on ${full} of the last ${active} days`;
}
