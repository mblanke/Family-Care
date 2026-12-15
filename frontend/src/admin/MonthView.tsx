// MonthView.tsx — admin month overview of appointments + birthdays + bills in a
// calendar grid. Every item is a button that opens a read-only detail dialog.
import { useState } from "react";
import { motion } from "framer-motion";
import { ChevronLeft, ChevronRight, Cake, Receipt, MapPin, Car, Pencil, Repeat, CalendarX } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { api } from "../api/client";
import { keys, usePeopleMap, useApiMutation } from "@/api/hooks";
import { AppointmentForm, formFromOccurrence } from "./AppointmentForm";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { ErrorState } from "@/components/QueryState";
import { MONTH_NAMES, ordinal, dueDayLabel } from "@/lib/dates";
import type { Occurrence, Birthday, Bill } from "../api/types";
import type { Person } from "../lib/people";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { formatTime } from "../lib/format";
import { staggerContainer, fadeUpItem, usePrefersReducedMotion } from "@/lib/motion";

// A calendar item the user can click on. Discriminated by `kind`.
type CalItem =
  | { kind: "appointment"; data: Occurrence }
  | { kind: "birthday"; data: Birthday }
  | { kind: "bill"; data: Bill };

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

function billDayLabel(b: Bill): string {
  return dueDayLabel(b.due_day_start, b.due_day_end);
}

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

// One day in the grid. Today is ringed. Each chip is a button (color + the text
// together, never color alone): person-tinted appointments, amber birthdays,
// green bills.
function DayCell({
  dayNum,
  appts,
  bdays,
  bills,
  year,
  isToday,
  peopleMap,
  onSelect,
}: {
  dayNum: number;
  appts: Occurrence[];
  bdays: Birthday[];
  bills: Bill[];
  year: number;
  isToday: boolean;
  peopleMap: Map<number, Person>;
  onSelect: (item: CalItem) => void;
}) {
  const chip =
    "flex w-full min-w-0 items-center gap-1 truncate rounded-xl border-2 px-2 py-1 text-left text-base font-semibold transition hover:brightness-95";
  return (
    <Card
      className={`flex min-h-[120px] min-w-0 flex-col gap-2 p-1 sm:p-3 ${isToday ? "ring-2 ring-primary" : ""}`}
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
            <button
              key={`${a.appointment_id}-${a.start}`}
              onClick={() => onSelect({ kind: "appointment", data: a })}
              className={chip}
              style={
                color
                  ? { borderColor: color, background: `${color}1f` }
                  : { borderColor: "hsl(var(--border))", background: "hsl(var(--accent))" }
              }
              title={a.title}
            >
              <span className="truncate">{a.title}</span>
            </button>
          );
        })}
        {bdays.map((b) => {
          const age = b.year ? year - b.year : null;
          return (
            <button
              key={`bday-${b.id}`}
              onClick={() => onSelect({ kind: "birthday", data: b })}
              className={`${chip} border-highlight/40 bg-highlight/15 text-highlight`}
              title={age != null ? `${b.name} turns ${age}` : `${b.name}'s birthday`}
            >
              <Cake className="h-4 w-4 shrink-0" aria-hidden />
              <span className="min-w-0 flex-1 truncate">{b.name}</span>
              {age != null && <span className="shrink-0 font-bold">({age})</span>}
            </button>
          );
        })}
        {bills.map((b) => (
          <button
            key={`bill-${b.id}`}
            onClick={() => onSelect({ kind: "bill", data: b })}
            className={`${chip} border-confirm/40 bg-confirm/15 text-confirm`}
            title={`${b.name} bill due`}
          >
            <Receipt className="h-4 w-4 shrink-0" aria-hidden />
            <span className="truncate">{b.name}</span>
          </button>
        ))}
      </div>
    </Card>
  );
}

function ItemDetails({
  item,
  peopleMap,
  year,
  onEdit,
  onCancelAppt,
}: {
  item: CalItem;
  peopleMap: Map<number, Person>;
  year: number;
  onEdit: (a: Occurrence) => void;
  onCancelAppt: (a: Occurrence) => void;
}) {
  if (item.kind === "appointment") {
    const a = item.data;
    const monthly = a.recurrence === "monthly";
    const person = a.person_id != null ? peopleMap.get(a.person_id) : undefined;
    const who = a.for_both ? "Both" : (person?.name ?? "Everyone");
    return (
      <div className="flex flex-col gap-3">
        <DialogHeader>
          <DialogTitle>{a.title}</DialogTitle>
          <DialogDescription>{formatTime(a.start)} · {who}</DialogDescription>
        </DialogHeader>
        {a.location && (
          <p className="flex items-center gap-2 text-big">
            <MapPin className="h-5 w-5 shrink-0 text-muted-foreground" /> {a.location}
          </p>
        )}
        {a.needs_ride && (
          <p className="flex items-center gap-2 text-big font-semibold text-primary">
            <Car className="h-5 w-5 shrink-0" /> Needs a ride
          </p>
        )}
        {a.notes && <p className="text-base text-muted-foreground">{a.notes}</p>}
        {monthly && (
          <p className="flex items-center gap-2 text-base">
            <Repeat className="h-5 w-5 shrink-0 text-muted-foreground" aria-hidden /> Repeats every month
          </p>
        )}
        <div className="flex flex-wrap gap-touch">
          <Button variant="outline" onClick={() => onEdit(a)}>
            <Pencil /> Edit
          </Button>
          <Button variant="outline" onClick={() => onCancelAppt(a)}>
            <CalendarX /> Cancel appointment
          </Button>
        </div>
      </div>
    );
  }
  if (item.kind === "birthday") {
    const b = item.data;
    const age = b.year ? year - b.year : null;
    return (
      <DialogHeader>
        <DialogTitle className="flex items-center gap-2">
          <Cake className="h-6 w-6 text-highlight" /> {b.name}
          {age != null ? <span className="text-highlight">· turns {age}</span> : ""}
        </DialogTitle>
        <DialogDescription>
          Birthday · {MONTH_NAMES[b.month - 1]} {ordinal(b.day)}
          {b.year ? ` · born ${b.year}` : ""}
        </DialogDescription>
      </DialogHeader>
    );
  }
  const b = item.data;
  return (
    <DialogHeader>
      <DialogTitle className="flex items-center gap-2">
        <Receipt className="h-6 w-6 text-confirm" /> {b.name}
      </DialogTitle>
      <DialogDescription>
        {b.holder ? `${b.holder} · ` : ""}
        Due {billDayLabel(b)}
        {b.cadence === "annual" ? ` of ${MONTH_NAMES[(b.month ?? 1) - 1]}` : " each month"}
      </DialogDescription>
    </DialogHeader>
  );
}

export function MonthView() {
  const now = new Date();
  const [year, setYear] = useState(now.getFullYear());
  const [month, setMonth] = useState(now.getMonth()); // 0-indexed
  const [selected, setSelected] = useState<CalItem | null>(null);
  const [editing, setEditing] = useState<Occurrence | null>(null);
  const [cancelling, setCancelling] = useState<Occurrence | null>(null);
  // `one`: cancel just this date of a monthly series; otherwise the whole appointment.
  const cancelAppt = useApiMutation(
    ({ a, one }: { a: Occurrence; one: boolean }) =>
      api.post(one
        ? `/api/appointments/${a.appointment_id}/occurrences/${a.start.slice(0, 10)}/cancel`
        : `/api/appointments/${a.appointment_id}/cancel`),
    {
      success: ({ one }) => (one ? "This date cancelled" : "Appointment cancelled"),
      invalidate: [["appointments"], keys.week, keys.today],
      onDone: () => { setCancelling(null); setSelected(null); },
    },
  );
  const reduced = usePrefersReducedMotion();

  const { map: peopleMap } = usePeopleMap();

  const { start, end } = getMonthBounds(year, month);
  const { data: appts = [], isLoading, isError, refetch } = useQuery({
    queryKey: ["appointments", start, end],
    queryFn: () => api.get<Occurrence[]>(`/api/appointments?start=${start}&end=${end}`),
  });
  // Birthdays + bills recur, so we match on month/day rather than a stored date.
  const { data: bdays = [] } = useQuery({
    queryKey: keys.birthdays,
    queryFn: () => api.get<Birthday[]>("/api/birthdays"),
  });
  const { data: bills = [] } = useQuery({
    queryKey: keys.bills,
    queryFn: () => api.get<Bill[]>("/api/bills"),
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

  // A bill falls on day `d` if d is within its due window, and (monthly → every
  // month) or (annual → only its month).
  function billsOn(d: number): Bill[] {
    return bills.filter((b) => {
      if (!b.active) return false;
      if (b.cadence === "annual" && b.month !== month + 1) return false;
      const endDay = b.due_day_end ?? b.due_day_start;
      return d >= b.due_day_start && d <= endDay;
    });
  }

  // Build grid cells: leading blanks + numbered days
  const cells: Array<{
    dayNum: number | null;
    iso: string | null;
    appts: Occurrence[];
    bdays: Birthday[];
    bills: Bill[];
  }> = [];
  for (let i = 0; i < firstDay; i++)
    cells.push({ dayNum: null, iso: null, appts: [], bdays: [], bills: [] });
  for (let d = 1; d <= daysInMonth; d++) {
    const iso = `${year}-${String(month + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
    cells.push({
      dayNum: d,
      iso,
      appts: appts.filter((a) => isoDate(a.start) === iso),
      bdays: bdays.filter((b) => b.month === month + 1 && b.day === d),
      bills: billsOn(d),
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
      ) : isError ? (
        <ErrorState onRetry={refetch} />
      ) : (
        <motion.div
          key={`${year}-${month}`}
          variants={staggerContainer}
          initial={reduced ? false : "hidden"}
          animate="show"
          className="grid grid-cols-7 gap-1 sm:gap-2 [&>*]:min-w-0"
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
                  bills={c.bills}
                  year={year}
                  isToday={c.iso === todayIso}
                  peopleMap={peopleMap}
                  onSelect={setSelected}
                />
              </motion.div>
            ),
          )}
        </motion.div>
      )}

      <Dialog open={!!selected} onOpenChange={(open) => { if (!open) { setSelected(null); setEditing(null); } }}>
        <DialogContent>
          {editing ? (
            <>
              <DialogTitle className="sr-only">Edit appointment</DialogTitle>
              <AppointmentForm
                people={Array.from(peopleMap.values())}
                apptId={editing.appointment_id}
                initial={formFromOccurrence(editing)}
                seriesStart={editing.series_start}
                onSaved={() => { setEditing(null); setSelected(null); }}
                onCancel={() => setEditing(null)}
              />
            </>
          ) : (
            selected && (
              <ItemDetails
                item={selected}
                peopleMap={peopleMap}
                year={year}
                onEdit={setEditing}
                onCancelAppt={setCancelling}
              />
            )
          )}
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={!!cancelling}
        title="Cancel this appointment?"
        body={
          cancelling?.recurrence === "monthly"
            ? `${cancelling.title} repeats every month. Cancel just this date, or every month?`
            : cancelling?.title
        }
        confirmLabel={cancelling?.recurrence === "monthly" ? "Every month" : "Cancel appointment"}
        cancelLabel="Keep it"
        altLabel={cancelling?.recurrence === "monthly" ? "Just this date" : undefined}
        onAlt={() => cancelling && cancelAppt.mutate({ a: cancelling, one: true })}
        onConfirm={() => cancelling && cancelAppt.mutate({ a: cancelling, one: false })}
        onCancel={() => setCancelling(null)}
      />
    </div>
  );
}
