// MonthView.tsx — admin month overview of all appointments + birthdays in a calendar grid
import { useState } from "react";
import { motion } from "framer-motion";
import { ChevronLeft, ChevronRight, Cake } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { api } from "../api/client";
import { keys, usePeopleMap } from "@/api/hooks";
import type { Occurrence, Birthday } from "../api/types";
import type { Person } from "../lib/people";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { staggerContainer, fadeUpItem, usePrefersReducedMotion } from "@/lib/motion";

function getMonthBounds(year: number, month: number): { start: string; end: string } {
  const end = new Date(year, month + 1, 0);
  return {
    start: `${year}-${String(month + 1).padStart(2, "0")}-01T00:00:00`,
    end: end.toISOString().slice(0, 10) + "T23:59:59",
  };
}

function isoDate(iso: string): string {
  return iso.slice(0, 10);
}

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

// One day in the grid. Today is ringed; each chip is tinted with the person's
// color (color + the title text together, never color alone).
function DayCell({
  dayNum,
  appts,
  bdays,
  isToday,
  peopleMap,
}: {
  dayNum: number;
  appts: Occurrence[];
  bdays: Birthday[];
  isToday: boolean;
  peopleMap: Map<number, Person>;
}) {
  return (
    <Card
      className={`flex min-h-[120px] flex-col gap-2 p-3 ${
        isToday ? "ring-2 ring-primary" : ""
      }`}
    >
      <span
        className={`text-base font-bold ${
          isToday
            ? "grid h-8 w-8 place-content-center rounded-full bg-primary text-primary-foreground"
            : "text-muted-foreground"
        }`}
      >
        {dayNum}
      </span>
      <div className="flex flex-col gap-1.5">
        {appts.map((a) => {
          const person = a.person_id != null ? peopleMap.get(a.person_id) : undefined;
          const color = person?.color;
          return (
            <div
              key={`${a.appointment_id}-${a.start}`}
              className="truncate rounded-xl border-2 px-2 py-1 text-base font-semibold"
              style={
                color
                  ? { borderColor: color, background: `${color}1f` }
                  : { borderColor: "hsl(var(--border))", background: "hsl(var(--accent))" }
              }
              title={a.title}
            >
              {a.title}
            </div>
          );
        })}
        {bdays.map((b) => (
          <div
            key={`bday-${b.id}`}
            className="flex items-center gap-1 truncate rounded-xl border-2 border-highlight/40 bg-highlight/15 px-2 py-1 text-base font-semibold text-highlight"
            title={`${b.name}'s birthday`}
          >
            <Cake className="h-4 w-4 shrink-0" aria-hidden />
            <span className="truncate">{b.name}</span>
          </div>
        ))}
      </div>
    </Card>
  );
}

export function MonthView() {
  const now = new Date();
  const [year, setYear] = useState(now.getFullYear());
  const [month, setMonth] = useState(now.getMonth()); // 0-indexed
  const reduced = usePrefersReducedMotion();

  const { map: peopleMap } = usePeopleMap();

  const { start, end } = getMonthBounds(year, month);
  const { data: appts = [], isLoading } = useQuery({
    queryKey: ["appointments", start, end],
    queryFn: () => api.get<Occurrence[]>(`/api/appointments?start=${start}&end=${end}`),
  });
  // Birthdays recur every year, so we match on month/day regardless of year.
  const { data: bdays = [] } = useQuery({
    queryKey: keys.birthdays,
    queryFn: () => api.get<Birthday[]>("/api/birthdays"),
  });

  function prev(): void {
    const d = new Date(year, month - 1, 1);
    setYear(d.getFullYear());
    setMonth(d.getMonth());
  }
  function next(): void {
    const d = new Date(year, month + 1, 1);
    setYear(d.getFullYear());
    setMonth(d.getMonth());
  }

  const monthName = new Date(year, month, 1).toLocaleDateString(undefined, {
    month: "long",
    year: "numeric",
  });
  const firstDay = new Date(year, month, 1).getDay(); // 0=Sun
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const todayIso = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(
    now.getDate(),
  ).padStart(2, "0")}`;

  // Build grid cells: leading blanks + numbered days
  const cells: Array<{
    dayNum: number | null;
    iso: string | null;
    appts: Occurrence[];
    bdays: Birthday[];
  }> = [];
  for (let i = 0; i < firstDay; i++) cells.push({ dayNum: null, iso: null, appts: [], bdays: [] });
  for (let d = 1; d <= daysInMonth; d++) {
    const iso = `${year}-${String(month + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
    cells.push({
      dayNum: d,
      iso,
      appts: appts.filter((a) => isoDate(a.start) === iso),
      bdays: bdays.filter((b) => b.month === month + 1 && b.day === d),
    });
  }

  return (
    <div className="flex flex-col gap-6 p-6">
      <header className="flex items-center gap-4">
        <Button variant="outline" size="icon" onClick={prev} aria-label="Previous month">
          <ChevronLeft />
        </Button>
        <h2 className="flex-1 text-center font-display text-big font-bold">{monthName}</h2>
        <Button variant="outline" size="icon" onClick={next} aria-label="Next month">
          <ChevronRight />
        </Button>
      </header>

      <div className="grid grid-cols-7 gap-2 text-center text-base font-bold text-muted-foreground">
        {WEEKDAYS.map((d) => (
          <span key={d}>{d}</span>
        ))}
      </div>

      {isLoading ? (
        <div className="grid grid-cols-7 gap-2">
          {Array.from({ length: 35 }).map((_, i) => (
            <Skeleton key={i} className="min-h-[120px] w-full rounded-2xl" />
          ))}
        </div>
      ) : (
        <motion.div
          key={`${year}-${month}`}
          variants={staggerContainer}
          initial={reduced ? false : "hidden"}
          animate="show"
          className="grid grid-cols-7 gap-2"
        >
          {cells.map((c, i) =>
            c.dayNum === null || c.iso === null ? (
              <div key={`blank-${i}`} className="min-h-[120px]" />
            ) : (
              <motion.div key={c.iso} variants={fadeUpItem}>
                <DayCell
                  dayNum={c.dayNum}
                  appts={c.appts}
                  bdays={c.bdays}
                  isToday={c.iso === todayIso}
                  peopleMap={peopleMap}
                />
              </motion.div>
            ),
          )}
        </motion.div>
      )}
    </div>
  );
}
