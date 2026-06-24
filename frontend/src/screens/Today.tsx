import { motion } from "framer-motion";
import { CalendarClock, Car, ListTodo, Cake, MapPin } from "lucide-react";
import { useToday, usePeopleMap } from "@/api/hooks";
import type { Occurrence } from "../api/types";
import type { Person } from "../lib/people";
import { formatTime } from "../lib/format";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { PersonBadge } from "../components/PersonBadge";
import { StatCard } from "@/components/StatCard";
import { staggerContainer, fadeUpItem } from "@/lib/motion";

function greetingFor(hour: number): string {
  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  return "Good evening";
}

export function Today({ onOpenNotes: _onOpenNotes }: { onOpenNotes?: () => void } = {}) {
  const { data, isLoading } = useToday();
  const { map } = usePeopleMap();

  if (isLoading || !data) return <TodaySkeleton />;

  const now = new Date();
  const dateLine = now.toLocaleDateString(undefined, {
    weekday: "long",
    month: "long",
    day: "numeric",
  });
  const next = data.appointments[0];
  const nextBirthday = data.upcoming_birthdays[0];

  return (
    <div className="flex flex-col gap-6 p-6">
      <header>
        <p className="text-base font-semibold text-muted-foreground">{greetingFor(now.getHours())}</p>
        <h2 className="font-display text-huge font-bold leading-tight">{dateLine}</h2>
      </header>

      <NextUp appt={next} person={next?.person_id != null ? map.get(next.person_id) : undefined} />

      <motion.div
        variants={staggerContainer}
        initial="hidden"
        animate="show"
        className="grid grid-cols-2 gap-4 lg:grid-cols-4"
      >
        <StatCard icon={CalendarClock} value={data.appointments.length} label="Appointments today" />
        <StatCard icon={Car} value={data.rides_today.length} label="Rides today" />
        <StatCard icon={ListTodo} value={data.open_todos.length} label="To-dos open" />
        <StatCard
          icon={Cake}
          value={nextBirthday?.days_until ?? 0}
          label={nextBirthday ? `days to ${nextBirthday.name}'s birthday` : "No upcoming birthdays"}
        />
      </motion.div>

      {data.upcoming_birthdays.length > 0 && (
        <motion.section variants={staggerContainer} initial="hidden" animate="show" className="flex flex-col gap-3">
          <h3 className="font-display text-big font-bold">Coming up</h3>
          {data.upcoming_birthdays.map((b) => (
            <motion.div key={b.birthday_id} variants={fadeUpItem}>
              <Card className="flex items-center gap-4 p-4">
                <span className="grid h-12 w-12 shrink-0 place-content-center rounded-2xl bg-highlight/15 text-highlight">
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

function NextUp({ appt, person }: { appt?: Occurrence; person?: Person }) {
  return (
    <Card className="overflow-hidden p-0">
      <div className="flex items-center justify-between gap-3 bg-gradient-to-br from-primary to-primary/70 px-6 py-3 text-primary-foreground">
        <p className="text-base font-bold uppercase tracking-wide">Next up</p>
        {appt?.needs_ride && (
          <Badge variant="outline" className="border-primary-foreground/40 bg-white/15 text-primary-foreground">
            <Car className="h-5 w-5" /> Needs a ride
          </Badge>
        )}
      </div>
      <div className="flex flex-col gap-2 p-6">
        {appt ? (
          <>
            <div className="font-display text-huge font-bold leading-none tabular-nums">
              {formatTime(appt.start)}
            </div>
            <div className="text-big font-semibold">{appt.title}</div>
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
