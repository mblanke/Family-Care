import { motion } from "framer-motion";
import { CalendarClock, Car, ListTodo, Cake, MapPin, Receipt, Pill, NotebookPen, Volume2, Check } from "lucide-react";
import { useCareFeed, useToday, usePeopleMap, useApiMutation, keys } from "@/api/hooks";
import { api } from "../api/client";
import type { Occurrence, BillDue, PickupDue } from "../api/types";
import type { Person } from "../lib/people";
import { formatTime, formatCountdown, formatDay } from "../lib/format";
import { useNow } from "@/lib/useNow";
import { useAuth } from "../lib/auth";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { PersonBadge } from "../components/PersonBadge";
import { StatCard } from "@/components/StatCard";
import { ErrorState } from "@/components/QueryState";
import { CareFeed } from "@/components/CareFeed";
import { CheckinCard } from "@/components/CheckinCard";
import { PillboxToday } from "@/components/PillboxToday";
import { WeatherChip } from "@/components/WeatherChip";
import { PhotoCard } from "@/components/PhotoCard";
import { TalkToBoard } from "@/components/TalkToBoard";
import { EnablePushButton } from "@/components/EnablePushButton";
import { composeDaySummary } from "@/lib/readDay";
import { speak, speechSynthesisSupported } from "@/lib/voice";
import { staggerContainer, fadeUpItem } from "@/lib/motion";
import { daypartFor, DAYPART } from "@/lib/daylight";
import { cn } from "@/lib/utils";

function greetingFor(hour: number): string {
  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  return "Good evening";
}

export function Today({ onOpenNotes, onNavigate }: { onOpenNotes?: () => void; onNavigate?: (tab: string) => void } = {}) {
  const { data, isLoading, isError, refetch } = useToday();
  const { data: feed } = useCareFeed();
  const { map } = usePeopleMap();
  const now = useNow();
  const { user } = useAuth();
  const pickup = useApiMutation(
    (pid: number) => api.post(`/api/people/${pid}/med-pickup/done`),
    { success: "Marked picked up", invalidate: [keys.today] },
  );

  if (isLoading) return <TodaySkeleton />;
  if (isError || !data) {
    return (
      <div className="p-6">
        <ErrorState onRetry={refetch} />
      </div>
    );
  }

  const dateLine = now.toLocaleDateString(undefined, {
    weekday: "long",
    month: "long",
    day: "numeric",
  });
  const next = data.appointments[0];
  const isParent = user?.role === "parent";
  const go = (tab: string) => () => onNavigate?.(tab);

  return (
    <div className="flex flex-col gap-6 p-6">
      {isParent && user?.person_id != null && <PillboxToday personId={user.person_id} />}

      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 flex-col gap-1">
          <p className="text-base font-semibold text-muted-foreground">{greetingFor(now.getHours())}</p>
          <h2 className="font-display text-huge font-bold leading-tight">{dateLine}</h2>
          <WeatherChip />
        </div>
        <div className="flex flex-col items-end gap-2">
          <EnablePushButton />
          {speechSynthesisSupported() && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => speak(composeDaySummary(data, feed?.nudges ?? [], now))}
              aria-label="Read me the day"
            >
              <Volume2 className="h-5 w-5" />
              <span className="hidden sm:inline">Read the day</span>
            </Button>
          )}
        </div>
      </header>

      {/* The check-in is the parent's own "we're fine" signal; family only read its status. */}
      {isParent ? (
        <CheckinCard checkedIn={data.checked_in_today} />
      ) : (
        data.checked_in_today != null && (
          <p className="flex items-center gap-2 text-base font-semibold text-muted-foreground" role="status">
            {data.checked_in_today && <Check className="h-5 w-5 shrink-0 text-confirm" aria-hidden />}
            {data.checked_in_today ? "The parents checked in today." : "No check-in from the parents yet today."}
          </p>
        )
      )}

      <NextUp appt={next} person={next?.person_id != null ? map.get(next.person_id) : undefined} now={now} />

      {/* Bills and pickups have their own sections below — don't say them twice. */}
      <CareFeed
        exclude={["bill_due", "pickup_due"]}
        onNavigate={onNavigate ?? (tab => { if (tab === "notes") onOpenNotes?.(); })}
      />

      <TalkToBoard />

      {/* Glanceable counts for the family; each opens its section. Parents get the pillbox instead. */}
      {!isParent && (
        <motion.div
          variants={staggerContainer}
          initial="hidden"
          animate="show"
          className="grid grid-cols-1 gap-4 sm:grid-cols-3"
        >
          {[
            { icon: CalendarClock, value: data.appointments.length, label: "Appointments today", tab: "schedule" },
            { icon: Car, value: data.rides_today.length, label: "Rides today", tab: "schedule" },
            { icon: ListTodo, value: data.open_todos.length, label: "To-dos open", tab: "todo" },
          ].map(({ tab, ...c }) => (
            <button key={c.label} onClick={go(tab)} className="h-full text-left" aria-label={`${c.value} ${c.label} — open`}>
              <StatCard {...c} tint={tab === "todo" ? "note" : "appt"} />
            </button>
          ))}
        </motion.div>
      )}

      {data.bills_due.length > 0 && (
        <motion.section variants={staggerContainer} initial="hidden" animate="show" className="flex flex-col gap-3">
          <h3 className="font-display text-big font-bold">Bills due soon</h3>
          {data.bills_due.map((bill: BillDue) => (
            <motion.div key={bill.id} variants={fadeUpItem}>
              <Card className="flex items-center gap-4 border-tint-bill-border bg-tint-bill p-4">
                <span className="grid h-12 w-12 shrink-0 place-content-center rounded-2xl bg-card/70 text-tint-bill-ink">
                  <Receipt className="h-6 w-6" />
                </span>
                <p className="text-big">
                  <span className="font-semibold">{bill.name}</span>
                  {" · "}
                  {bill.day_label}
                  {bill.holder ? ` (${bill.holder})` : ""}
                </p>
              </Card>
            </motion.div>
          ))}
        </motion.section>
      )}

      {data.med_pickups_due.length > 0 && (
        <motion.section variants={staggerContainer} initial="hidden" animate="show" className="flex flex-col gap-3">
          <h3 className="font-display text-big font-bold">Medication pickups</h3>
          {data.med_pickups_due.map((p: PickupDue) => (
            <motion.div key={p.person_id} variants={fadeUpItem}>
              <Card className="flex flex-wrap items-center justify-between gap-4 border-tint-med-border bg-tint-med p-4">
                <div className="flex items-center gap-4">
                  <span className="grid h-12 w-12 shrink-0 place-content-center rounded-2xl bg-card/70 text-tint-med-ink">
                    <Pill className="h-6 w-6" />
                  </span>
                  <p className="text-big">
                    <span className="font-semibold">Pick up {p.person_name}'s meds</span>
                    {" · "}
                    {formatDay(p.next_pickup)}
                  </p>
                </div>
                {user?.role === "admin" && (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => pickup.mutate(p.person_id)}
                    disabled={pickup.isPending}
                  >
                    Picked up
                  </Button>
                )}
              </Card>
            </motion.div>
          ))}
        </motion.section>
      )}

      {(data.new_notes_count ?? 0) > 0 && (
        <motion.div variants={fadeUpItem} initial="hidden" animate="show">
          <Card className="flex items-center gap-4 border-tint-note-border bg-tint-note p-4">
            <button
              className="flex items-center gap-4 text-big font-semibold text-left flex-1"
              onClick={onOpenNotes}
            >
              <span className="grid h-12 w-12 shrink-0 place-content-center rounded-2xl bg-card/70 text-tint-note-ink">
                <NotebookPen className="h-6 w-6" aria-hidden="true" />
              </span>
              {data.new_notes_count} new note{data.new_notes_count === 1 ? "" : "s"}
            </button>
          </Card>
        </motion.div>
      )}

      <PhotoCard />

      {data.upcoming_birthdays.length > 0 && (
        <motion.section variants={staggerContainer} initial="hidden" animate="show" className="flex flex-col gap-3">
          <h3 className="font-display text-big font-bold">Coming up</h3>
          {data.upcoming_birthdays.map((b) => (
            <motion.div key={b.birthday_id} variants={fadeUpItem}>
              <Card className="flex items-center gap-4 border-tint-fete-border bg-tint-fete p-4">
                <span className="grid h-12 w-12 shrink-0 place-content-center rounded-2xl bg-card/70 text-tint-fete-ink">
                  <Cake className="h-6 w-6" />
                </span>
                <p className="text-big">
                  <span className="font-semibold">{b.name}</span>
                  {b.days_until === 0 ? "'s birthday is today!" : ` in ${b.days_until} day${b.days_until === 1 ? "" : "s"}`}
                  {b.turning ? ` (turning ${b.turning})` : ""}
                </p>
              </Card>
            </motion.div>
          ))}
        </motion.section>
      )}
    </div>
  );
}

function NextUp({ appt, person, now }: { appt?: Occurrence; person?: Person; now: Date }) {
  const countdown = appt ? formatCountdown(appt.start, now) : null;
  const isClose = appt
    ? (new Date(appt.start).getTime() - now.getTime() > 0 &&
       new Date(appt.start).getTime() - now.getTime() <= 60 * 60000)
    : false;
  // The hero wears the sky for the current part of day (see lib/daylight.ts).
  const part = DAYPART[daypartFor(now.getHours())];

  return (
    <Card className={cn("relative overflow-hidden border-none p-0", part.hero)}>
      {part.sun && (
        <span
          aria-hidden
          className="absolute -right-8 -top-8 h-32 w-32 rounded-full"
          style={{ background: "radial-gradient(circle, #fff6d9 0%, #ffe9a8 45%, rgba(255,233,168,0) 72%)" }}
        />
      )}
      <div className={cn("relative flex flex-wrap items-center justify-between gap-x-3 gap-y-1 px-6 py-3", part.topText)}>
        <p className="whitespace-nowrap text-base font-bold uppercase tracking-wide">Next up</p>
        {appt?.needs_ride && (
          <Badge variant="outline" className="whitespace-nowrap border-current bg-white/25 text-current">
            <Car className="h-5 w-5" /> {appt.driver_name ? `${appt.driver_name} is driving` : "Needs a ride"}
          </Badge>
        )}
      </div>
      <div className="relative mx-2.5 mb-2.5 flex flex-col gap-2 rounded-xl bg-card/95 p-5">
        {appt ? (
          <>
            <div className="font-display text-huge font-bold leading-none tabular-nums">
              {formatTime(appt.start)}
            </div>
            <div className="text-big font-semibold">{appt.title}</div>
            {countdown && (
              <div className={`flex items-center gap-2 text-base ${isClose ? "text-highlight" : "text-muted-foreground"}`}>
                <CalendarClock className="h-5 w-5 shrink-0" />
                {countdown}
              </div>
            )}
            {appt.location && (
              <div className="flex items-center gap-2 text-base text-muted-foreground">
                <MapPin className="h-5 w-5 shrink-0" />
                {appt.location}
              </div>
            )}
            <div className="mt-1 flex flex-wrap gap-2">
              {appt.for_both ? (
                <Badge variant="secondary">For both</Badge>
              ) : (
                person && <PersonBadge person={person} />
              )}
            </div>
          </>
        ) : (
          <p className="text-big text-muted-foreground">Nothing scheduled today. Enjoy the calm.</p>
        )}
      </div>
    </Card>
  );
}

function TodaySkeleton() {
  return (
    <div className="flex flex-col gap-6 p-6">
      <div className="flex flex-col gap-2">
        <Skeleton className="h-6 w-40" />
        <Skeleton className="h-12 w-72" />
      </div>
      <Skeleton className="h-44 w-full rounded-2xl" />
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} className="h-24 w-full rounded-2xl" />
        ))}
      </div>
    </div>
  );
}
