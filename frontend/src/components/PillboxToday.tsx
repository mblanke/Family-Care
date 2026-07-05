// Today's pillbox: one big tappable button per scheduled time-of-day, showing whether
// that slot has been taken. This is the elderly-facing "✓ took it" affordance — tapping
// it both reassures (visible green check) and clears the matching "Needs attention" nudge.
import { Check } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { api } from "../api/client";
import { keys, useApiMutation } from "@/api/hooks";
import type { DayAdmin } from "../api/types";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";

const SLOT_LABEL: Record<string, string> = {
  morning: "Breakfast",
  noon: "Lunch",
  evening: "Dinner",
  bedtime: "Nighttime",
};

export function PillboxToday({ personId }: { personId: number }) {
  const { data } = useQuery({
    queryKey: keys.medAdmin(personId),
    queryFn: () => api.get<DayAdmin>(`/api/people/${personId}/med-admin`),
  });

  // Marking changes the care feed (a met reminder disappears) and Today, so refresh both.
  // Optimistic: the check flips the instant it's tapped — reassurance shouldn't lag the network.
  const invalidate = [keys.medAdmin(personId), keys.careFeed, keys.today];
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
  if (slots.length === 0) return null; // nothing scheduled — no tracker, no clutter

  return (
    <Card className="flex flex-col gap-3 p-5">
      <h3 className="font-display text-big font-bold">Today's pillbox</h3>
      <p className="text-base text-muted-foreground">Tap each one once you've taken it.</p>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {slots.map((s) => {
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
    </Card>
  );
}
