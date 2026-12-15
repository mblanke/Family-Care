// AppointmentForm.tsx — create/edit an appointment (admin + family).
// react-hook-form + zod: errors appear inline on submit, fields never block silently.
import { useRef } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Car, Check, Repeat, Save, CalendarDays } from "lucide-react";
import { api } from "../api/client";
import { useApiMutation, keys } from "@/api/hooks";
import type { Occurrence, PersonApi } from "../api/types";
import { apptSchema, type ApptForm } from "@/lib/schemas";
import { PersonBadge } from "../components/PersonBadge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { cn } from "@/lib/utils";

interface Props {
  people: PersonApi[];
  apptId?: number;
  initial?: Partial<ApptForm>;
  /** First start of the series being edited; kept as the anchor unless the date is changed. */
  seriesStart?: string | null;
  onSaved: () => void;
  onCancel: () => void;
}

const hhmm = (iso: string | null) => (iso ? iso.slice(11, 16) : "");

/** Prefill the form from a calendar occurrence, carrying its repeat setting through. */
export function formFromOccurrence(o: Occurrence): Partial<ApptForm> {
  return {
    title: o.title,
    date: o.start.slice(0, 10),
    startTime: hhmm(o.start),
    endTime: hhmm(o.end),
    location: o.location ?? "",
    personMode: o.for_both || o.person_id == null ? "both" : o.person_id,
    needsRide: o.needs_ride,
    monthly: o.recurrence === "monthly",
    notes: o.notes ?? "",
  };
}

/** `anchor` = the series start + the occurrence date the form opened with. While the
 *  series stays monthly and the date is untouched, the series keeps its first date
 *  (no per-occurrence exceptions exist, so sending the clicked repeat would move it). */
const dayMs = 86_400_000;
const utc = (d: string) => Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10));
const daysBetween = (a: string, b: string) => Math.round((utc(b) - utc(a)) / dayMs);
const shiftDay = (d: string, n: number) => new Date(utc(d) + n * dayMs).toISOString().slice(0, 10);

export function buildBody(f: ApptForm, anchor?: { seriesStart?: string | null; openedDate?: string }) {
  const forBoth = f.personMode === "both";
  // Editing a series: move the series start by the same number of days, so earlier repeats stay.
  const date =
    f.monthly && anchor?.seriesStart && anchor.openedDate
      ? shiftDay(anchor.seriesStart.slice(0, 10), daysBetween(anchor.openedDate, f.date))
      : f.date;
  return {
    title: f.title,
    start: `${date}T${f.startTime}:00`,
    end: f.endTime ? `${date}T${f.endTime}:00` : null,
    location: f.location || null,
    person_id: forBoth ? null : typeof f.personMode === "number" ? f.personMode : null,
    for_both: forBoth,
    needs_ride: f.needsRide,
    notes: f.notes || null,
    recurrence: f.monthly ? ("monthly" as const) : ("none" as const),
    recur_day: f.monthly ? parseInt(date.slice(8, 10), 10) : null,
  };
}

const EMPTY: ApptForm = {
  title: "",
  date: "",
  startTime: "",
  endTime: "",
  location: "",
  personMode: "both",
  needsRide: false,
  monthly: false,
  notes: "",
};

/** Where a save goes. Editing one date of a monthly series ("just this date") moves that date out
 *  into its own one-off; "every month" edits the series, keeping its first date as the anchor. */
export function saveRequest(
  f: ApptForm,
  o: { apptId?: number; scope: "one" | "all"; seriesStart?: string | null; openedDate?: string },
): { method: "post" | "put"; url: string; body: ReturnType<typeof buildBody> } {
  if (o.apptId == null) return { method: "post", url: "/api/appointments", body: buildBody(f) };
  if (o.scope === "one" && o.openedDate) {
    return {
      method: "put",
      url: `/api/appointments/${o.apptId}/occurrences/${o.openedDate}`,
      body: buildBody({ ...f, monthly: false }),
    };
  }
  return {
    method: "put",
    url: `/api/appointments/${o.apptId}`,
    body: buildBody(f, { seriesStart: o.seriesStart, openedDate: o.openedDate }),
  };
}

export function AppointmentForm({ people, apptId, initial, seriesStart, onSaved, onCancel }: Props) {
  const form = useForm<ApptForm>({
    resolver: zodResolver(apptSchema),
    defaultValues: { ...EMPTY, ...initial },
  });

  // Which button saved: "just this date" or "every month" (only asked when editing a series).
  const scope = useRef<"one" | "all">("all");
  const save = useApiMutation(
    (f: ApptForm) => {
      const r = saveRequest(f, { apptId, scope: scope.current, seriesStart, openedDate: initial?.date });
      return r.method === "post" ? api.post(r.url, r.body) : api.put(r.url, r.body);
    },
    {
      success: () => (!apptId ? "Appointment saved" : scope.current === "one" ? "This date changed" : "Appointment updated"),
      invalidate: [keys.week, keys.today, ["appointments"]],
      onDone: onSaved,
    },
  );

  const personMode = form.watch("personMode");
  const editingSeries = apptId != null && initial?.monthly === true;

  return (
    <Card className="flex flex-col gap-4 p-6">
      <h3 className="font-display text-big font-bold">{apptId ? "Edit appointment" : "New appointment"}</h3>
      {editingSeries && (
        <p className="flex items-center gap-2 text-base font-semibold" role="note">
          <Repeat className="h-5 w-5 shrink-0" aria-hidden />
          This repeats every month. Save just this date, or every month.
        </p>
      )}

      <Form {...form}>
        <form className="flex flex-col gap-4" onSubmit={form.handleSubmit((f) => save.mutate(f))}>
          <FormField
            control={form.control}
            name="title"
            render={({ field }) => (
              <FormItem>
                <FormControl>
                  <Input placeholder="Title" aria-label="Title" {...field} />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
          <FormField
            control={form.control}
            name="date"
            render={({ field }) => (
              <FormItem>
                <FormControl>
                  <Input type="date" aria-label="Date" {...field} />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
          <div className="flex gap-3">
            <FormField
              control={form.control}
              name="startTime"
              render={({ field }) => (
                <FormItem className="flex-1">
                  <FormLabel className="sr-only">Start time</FormLabel>
                  <FormControl>
                    <Input type="time" aria-label="Start time" {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="endTime"
              render={({ field }) => (
                <FormItem className="flex-1">
                  <FormLabel className="sr-only">End time</FormLabel>
                  <FormControl>
                    <Input type="time" aria-label="End time" {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
          </div>
          <FormField
            control={form.control}
            name="location"
            render={({ field }) => (
              <FormItem>
                <FormControl>
                  <Input placeholder="Location (optional)" aria-label="Location" {...field} />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />

          {/* Who is this for — person chips use the identity colors (color + name) */}
          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              onClick={() => form.setValue("personMode", "both")}
              aria-pressed={personMode === "both"}
              className={cn(
                "rounded-2xl border-2 px-5 text-base font-bold transition-colors",
                personMode === "both" ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card",
              )}
            >
              Both
            </button>
            {people.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => form.setValue("personMode", p.id)}
                aria-pressed={personMode === p.id}
                className={cn(
                  "flex items-center gap-1 rounded-2xl border-2 p-1 pr-3 transition-colors",
                  personMode === p.id ? "border-primary bg-primary/10" : "border-transparent bg-card hover:bg-accent",
                )}
              >
                <PersonBadge person={p} />
                <Check aria-hidden className={cn("h-6 w-6 text-primary", personMode !== p.id && "invisible")} />
              </button>
            ))}
          </div>

          <FormField
            control={form.control}
            name="needsRide"
            render={({ field }) => (
              <FormItem>
                <Label className="flex items-center gap-4 text-big">
                  <Switch checked={field.value} onCheckedChange={field.onChange} aria-label="Needs a ride" />
                  <span className="inline-flex items-center gap-2">
                    <Car className="h-6 w-6" /> Needs a ride
                  </span>
                </Label>
              </FormItem>
            )}
          />
          <FormField
            control={form.control}
            name="monthly"
            render={({ field }) => (
              <FormItem>
                <Label className="flex items-center gap-4 text-big">
                  <Switch checked={field.value} onCheckedChange={field.onChange} aria-label="Repeat monthly" />
                  <span className="inline-flex items-center gap-2">
                    <Repeat className="h-6 w-6" /> Repeat monthly
                  </span>
                </Label>
              </FormItem>
            )}
          />

          <div className="flex flex-wrap gap-touch">
            {editingSeries ? (
              <>
                <Button type="submit" variant="outline" disabled={save.isPending} onClick={() => { scope.current = "one"; }}>
                  <CalendarDays /> Just this date
                </Button>
                <Button type="submit" disabled={save.isPending} onClick={() => { scope.current = "all"; }}>
                  <Repeat /> Every month
                </Button>
              </>
            ) : (
              <Button type="submit" disabled={save.isPending}>
                <Save /> {save.isPending ? "Saving…" : apptId ? "Update" : "Save"}
              </Button>
            )}
            <Button type="button" variant="outline" onClick={onCancel}>
              Cancel
            </Button>
          </div>
        </form>
      </Form>
    </Card>
  );
}
