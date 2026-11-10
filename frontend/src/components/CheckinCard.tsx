// The morning "we're doing fine" tap. Any activity quiets the care brain's
// no-activity alert; this is the explicit, zero-obligation way to say hello.
import { Sun, Check } from "lucide-react";
import { api } from "../api/client";
import { keys, useApiMutation } from "@/api/hooks";
import type { TodayData } from "../api/types";

export function CheckinCard({ checkedIn }: { checkedIn: boolean }) {
  const checkin = useApiMutation<void, TodayData>(() => api.post("/api/checkin"), {
    invalidate: [keys.today, keys.careFeed],
    optimistic: {
      key: keys.today,
      update: (old) => ({ ...old, checked_in_today: true }),
    },
  });

  if (checkedIn) {
    return (
      <p className="flex items-center gap-2 text-base font-semibold text-confirm" role="status">
        <Check className="h-5 w-5 shrink-0" aria-hidden /> Checked in — have a lovely day.
      </p>
    );
  }

  return (
    <button
      onClick={() => checkin.mutate()}
      className="flex min-h-[5rem] w-full items-center justify-center gap-3 rounded-2xl border-2 border-tint-fete-border bg-tint-fete p-4 text-big font-bold text-tint-fete-ink transition-colors hover:brightness-[0.98]"
    >
      <Sun className="h-8 w-8 shrink-0" aria-hidden />
      We're doing fine today
    </button>
  );
}
