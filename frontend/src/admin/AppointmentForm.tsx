// AppointmentForm.tsx — create/edit an appointment (admin + family).
// react-hook-form + zod: errors appear inline on submit, fields never block silently.
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Car, Repeat, Save } from "lucide-react";
import { api } from "../api/client";
import { useApiMutation, keys } from "@/api/hooks";
import type { PersonApi } from "../api/types";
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
  onSaved: () => void;
  onCancel: () => void;
}

function buildBody(f: ApptForm) {
  const forBoth = f.personMode === "both";
  return {
    title: f.title,
    start: `${f.date}T${f.startTime}:00`,
    end: f.endTime ? `${f.date}T${f.endTime}:00` : null,
    location: f.location || null,
    person_id: forBoth ? null : typeof f.personMode === "number" ? f.personMode : null,
    for_both: forBoth,
    needs_ride: f.needsRide,
    notes: f.notes || null,
    recurrence: f.monthly ? ("monthly" as const) : ("none" as const),
    recur_day: f.monthly ? parseInt(f.date.slice(8, 10), 10) : null,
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

export function AppointmentForm({ people, apptId, initial, onSaved, onCancel }: Props) {
  const form = useForm<ApptForm>({
    resolver: zodResolver(apptSchema),
    defaultValues: { ...EMPTY, ...initial },
  });

  const save = useApiMutation(
    (f: ApptForm) => {
      const body = buildBody(f);
      return apptId ? api.put(`/api/appointments/${apptId}`, body) : api.post("/api/appointments", body);
    },
    { success: apptId ? "Appointment updated" : "Appointment saved", invalidate: [keys.week, keys.today], onDone: onSaved },
  );

  const personMode = form.watch("personMode");

  return (
    <Card className="flex flex-col gap-4 p-6">
      <h3 className="font-display text-big font-bold">{apptId ? "Edit appointment" : "New appointment"}</h3>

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
                personMode === "both" ? "border-primary bg-primary text-primary-foreground" : "border-border",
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
                  "rounded-2xl p-1 transition",
                  personMode === p.id ? "ring-2 ring-primary ring-offset-2" : "opacity-60 hover:opacity-100",
                )}
              >
                <PersonBadge person={p} />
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

          <div className="flex gap-touch">
            <Button type="submit" disabled={save.isPending}>
              <Save /> {save.isPending ? "Saving…" : apptId ? "Update" : "Save"}
            </Button>
            <Button type="button" variant="outline" onClick={onCancel}>
              Cancel
            </Button>
          </div>
        </form>
      </Form>
    </Card>
  );
}
