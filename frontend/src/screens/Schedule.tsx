// Schedule.tsx — week agenda + driver roll-up card.
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Car, Plus, X } from "lucide-react";
import { api } from "../api/client";
import { keys, usePeopleMap, useApiMutation } from "@/api/hooks";
import type { WeekData, Occurrence } from "../api/types";
import { formatTime, formatDay } from "../lib/format";
import { useNow } from "@/lib/useNow";
import { AppointmentForm } from "../admin/AppointmentForm";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { ErrorState } from "@/components/QueryState";

function PersonDot({ color }: { color?: string }) {
  if (!color) return null;
  return <span aria-hidden className="h-3 w-3 shrink-0 rounded-full" style={{ background: color }} />;
}

function ApptRow({
  a,
  color,
  canEdit,
  onClaim,
  past,
}: {
  a: Occurrence;
  color?: string;
  canEdit?: boolean;
  onClaim?: (a: Occurrence, claim: boolean) => void;
  past?: boolean;
}) {
  return (
    <Card
      className="flex flex-wrap items-center gap-x-4 gap-y-2 p-4"
      style={color ? { borderLeftColor: color, borderLeftWidth: 6 } : undefined}
    >
      <span className="shrink-0 font-bold tabular-nums">{formatTime(a.start)}</span>
      <span className="flex min-w-[min(12rem,100%)] flex-1 items-center gap-2 text-big">
        <PersonDot color={color} />
        {a.title}
        {a.location ? ` · ${a.location}` : ""}
      </span>
      {a.needs_ride &&
        (a.driver_name ? (
          <span className="flex flex-wrap items-center gap-2">
            <Badge className="border-tint-bill-border bg-tint-bill text-tint-bill-ink">
              <Car className="h-5 w-5" /> {a.driver_name} is driving
            </Badge>
            {canEdit && onClaim && !past && (
              <Button variant="ghost" size="sm" onClick={() => onClaim(a, false)}>
                Can&rsquo;t anymore
              </Button>
            )}
          </span>
        ) : (
          <span className="flex flex-wrap items-center gap-2">
            <Badge>
              <Car className="h-5 w-5" /> Ride needed
            </Badge>
            {canEdit && onClaim && !past && (
              <Button variant="outline" size="sm" onClick={() => onClaim(a, true)}>
                I&rsquo;ll drive
              </Button>
            )}
          </span>
        ))}
    </Card>
  );
}

const weekday = (iso: string) => new Date(iso).toLocaleDateString(undefined, { weekday: "short" });

export function Schedule({ canEdit }: { canEdit: boolean }) {
  const [showForm, setShowForm] = useState(false);
  const now = useNow();
  // Rides already under way or over can't be claimed.
  const isPast = (a: Occurrence) => new Date(a.start).getTime() < now.getTime();
  const { map } = usePeopleMap();
  const { data: week, isLoading, isError, refetch } = useQuery({ queryKey: keys.week, queryFn: () => api.get<WeekData>("/api/week") });
  const people = Array.from(map.values());
  const claim = useApiMutation(
    (v: { a: Occurrence; claim: boolean }) =>
      api.post(`/api/appointments/${v.a.appointment_id}/ride-claim`, { claim: v.claim, on: v.a.start.slice(0, 10) }),
    {
      success: ({ claim: c }) => (c ? "Thanks — you're driving" : "Ride released"),
      invalidate: [keys.week, keys.today, keys.careFeed],
    },
  );
  const onClaim = (a: Occurrence, c: boolean) => claim.mutate({ a, claim: c });

  if (isLoading) {
    return (
      <div className="flex flex-col gap-4 p-6">
        <Skeleton className="h-12 w-48" />
        <Skeleton className="h-32 w-full rounded-2xl" />
        <Skeleton className="h-24 w-full rounded-2xl" />
      </div>
    );
  }
  if (isError || !week) {
    return (
      <div className="p-6">
        <ErrorState onRetry={refetch} />
      </div>
    );
  }

  const colorFor = (a: Occurrence) => (a.person_id != null ? map.get(a.person_id)?.color : undefined);

  return (
    <div className="flex flex-col gap-6 p-6">
      <h2 className="font-display text-huge font-bold">The next 7 days</h2>

      {/* Driver roll-up */}
      <Card className="flex flex-col gap-3 border-primary/40 bg-primary/5 p-5">
        <h3 className="flex items-center gap-2 font-display text-big font-bold">
          <Car className="h-6 w-6 text-primary" /> Rides this week
        </h3>
        {week.driver_runs.length === 0 ? (
          <p className="text-big text-muted-foreground">No rides needed this week.</p>
        ) : (
          // Rides that still need a driver first, then the rest; each in time order.
          [...week.driver_runs]
            .sort((x, y) => Number(!!x.driver_name) - Number(!!y.driver_name) || x.start.localeCompare(y.start))
            .map((r) => (
            <div key={`${r.appointment_id}-${r.start}`} className="flex flex-wrap items-center gap-3">
              <span className="shrink-0 font-bold tabular-nums">
                {weekday(r.start)} {formatTime(r.start)}
              </span>
              <span className="flex min-w-[min(10rem,100%)] flex-1 flex-wrap items-center gap-2 text-big">
                <PersonDot color={colorFor(r)} />
                <span>{r.title}</span>
                {r.location ? <span className="text-muted-foreground"> · {r.location}</span> : null}
              </span>
              {r.driver_name ? (
                <span className="flex flex-wrap items-center gap-2">
                  <span className="text-base font-semibold text-tint-bill-ink">{r.driver_name} is driving</span>
                  {canEdit && !isPast(r) && (
                    <Button variant="ghost" size="sm" onClick={() => onClaim(r, false)}>
                      Can&rsquo;t anymore
                    </Button>
                  )}
                </span>
              ) : (
                canEdit && !isPast(r) && (
                  <Button variant="outline" size="sm" onClick={() => onClaim(r, true)}>
                    I&rsquo;ll drive
                  </Button>
                )
              )}
            </div>
          ))
        )}
      </Card>

      {/* Day sections */}
      {week.days.map((day) => (
        <section key={day.date} className="flex flex-col gap-3">
          <h3 className="font-display text-big font-bold">{formatDay(day.date)}</h3>
          {day.appointments.length === 0 ? (
            <p className="pl-1 text-base text-muted-foreground">Nothing scheduled</p>
          ) : (
            day.appointments.map((a) => (
              <ApptRow key={`${a.appointment_id}-${a.start}`} a={a} color={colorFor(a)} canEdit={canEdit} onClaim={onClaim} past={isPast(a)} />
            ))
          )}
        </section>
      ))}

      {canEdit && (
        <Button variant={showForm ? "outline" : "default"} onClick={() => setShowForm((s) => !s)}>
          {showForm ? (
            <>
              <X /> Cancel
            </>
          ) : (
            <>
              <Plus /> Add appointment
            </>
          )}
        </Button>
      )}
      {canEdit && showForm && (
        <AppointmentForm people={people} onSaved={() => setShowForm(false)} onCancel={() => setShowForm(false)} />
      )}
    </div>
  );
}
