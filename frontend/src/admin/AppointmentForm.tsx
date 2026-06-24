// AppointmentForm.tsx — create/edit an appointment (admin + family)
import { useState } from "react";
import { Car, Repeat, Save } from "lucide-react";
import { api } from "../api/client";
import { useApiMutation, keys } from "@/api/hooks";
import type { PersonApi } from "../api/types";
import { PersonBadge } from "../components/PersonBadge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";

interface Props {
  people: PersonApi[];
  apptId?: number;
  initial?: Partial<FormState>;
  onSaved: () => void;
  onCancel: () => void;
}

interface FormState {
  title: string;
  date: string;
  startTime: string;
  endTime: string;
  location: string;
  personMode: "both" | number;
  needsRide: boolean;
  monthly: boolean;
  notes: string;
}

function buildBody(f: FormState) {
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

const EMPTY: FormState = {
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
  const [f, setF] = useState<FormState>({ ...EMPTY, ...initial });
  const set = <K extends keyof FormState>(k: K, v: FormState[K]) => setF((prev) => ({ ...prev, [k]: v }));

  const save = useApiMutation(
    () => {
      const body = buildBody(f);
      return apptId ? api.put(`/api/appointments/${apptId}`, body) : api.post("/api/appointments", body);
    },
    { success: apptId ? "Appointment updated" : "Appointment saved", invalidate: [keys.week, keys.today], onDone: onSaved },
  );

  function submit() {
    if (!f.title.trim() || !f.date || !f.startTime) return;
    save.mutate();
  }

  return (
    <Card className="flex flex-col gap-4 p-6">
      <h3 className="font-display text-big font-bold">{apptId ? "Edit appointment" : "New appointment"}</h3>

      <Input placeholder="Title" value={f.title} onChange={(e) => set("title", e.target.value)} aria-label="Title" />
      <Input type="date" value={f.date} onChange={(e) => set("date", e.target.value)} aria-label="Date" />
      <div className="flex gap-3">
        <Input type="time" className="flex-1" value={f.startTime} onChange={(e) => set("startTime", e.target.value)} aria-label="Start time" />
        <Input type="time" className="flex-1" value={f.endTime} onChange={(e) => set("endTime", e.target.value)} aria-label="End time" />
      </div>
      <Input placeholder="Location (optional)" value={f.location} onChange={(e) => set("location", e.target.value)} aria-label="Location" />

      {/* Who is this for — person chips use the identity colors (color + name) */}
      <div className="flex flex-wrap gap-3">
        <button
          onClick={() => set("personMode", "both")}
          aria-pressed={f.personMode === "both"}
          className={cn(
            "rounded-2xl border-2 px-5 text-base font-bold transition-colors",
            f.personMode === "both" ? "border-primary bg-primary text-primary-foreground" : "border-border",
          )}
        >
          Both
        </button>
        {people.map((p) => (
          <button
            key={p.id}
            onClick={() => set("personMode", p.id)}
            aria-pressed={f.personMode === p.id}
            className={cn(
              "rounded-2xl p-1 transition",
              f.personMode === p.id ? "ring-2 ring-primary ring-offset-2" : "opacity-60 hover:opacity-100",
            )}
          >
            <PersonBadge person={p} />
          </button>
        ))}
      </div>

      <Label className="flex items-center gap-4 text-big">
        <Switch checked={f.needsRide} onCheckedChange={(v) => set("needsRide", v)} aria-label="Needs a ride" />
        <span className="inline-flex items-center gap-2">
          <Car className="h-6 w-6" /> Needs a ride
        </span>
      </Label>
      <Label className="flex items-center gap-4 text-big">
        <Switch checked={f.monthly} onCheckedChange={(v) => set("monthly", v)} aria-label="Repeat monthly" />
        <span className="inline-flex items-center gap-2">
          <Repeat className="h-6 w-6" /> Repeat monthly
        </span>
      </Label>

      <div className="flex gap-touch">
        <Button onClick={submit} disabled={save.isPending}>
          <Save /> {save.isPending ? "Saving…" : apptId ? "Update" : "Save"}
        </Button>
        <Button variant="outline" onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </Card>
  );
}
