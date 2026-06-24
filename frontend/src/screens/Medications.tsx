import { useState, useEffect } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus, NotebookPen, Pill } from "lucide-react";
import { api } from "../api/client";
import { useAuth } from "../lib/auth";
import { usePersonPicker } from "../lib/personPicker";
import { keys, useApiMutation } from "@/api/hooks";
import { notify } from "@/lib/toast";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState } from "@/components/EmptyState";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ScanReview } from "../admin/ScanReview";
import type { MedPickup } from "../api/types";

interface Med {
  id: number;
  name: string;
  dose: string;
  slot: string;
  purpose: string | null;
  prescriber: string | null;
  prn: boolean;
  active: boolean;
  pack_pickup: string | null;
}
interface Change {
  id: number;
  change_type: string;
  summary: string;
  reason: string | null;
  recorded_at: string;
  medication_id: number | null;
}

const SLOTS: [string, string][] = [
  ["morning", "Morning"],
  ["noon", "Noon"],
  ["evening", "Evening"],
  ["bedtime", "Bedtime"],
];
const EMPTY_FORM = { name: "", dose: "", slot: "morning", purpose: "", prescriber: "", reason: "" };

function MedCard({ med, isAdmin, onChangeDose, onStop }: {
  med: Med;
  isAdmin: boolean;
  onChangeDose: (m: Med) => void;
  onStop: (m: Med) => void;
}) {
  return (
    <Card className="flex flex-col gap-1 p-4">
      <p className="text-big font-semibold">
        <span>{med.name}</span> — {med.dose}
        {med.prn ? " (as needed)" : ""}
      </p>
      {med.purpose && <p className="text-base text-muted-foreground">For: {med.purpose}</p>}
      {med.prescriber && <p className="text-base text-muted-foreground">Prescriber: {med.prescriber}</p>}
      {isAdmin && (
        <div className="mt-2 flex gap-touch">
          <Button variant="outline" size="sm" onClick={() => onChangeDose(med)}>
            Change dose
          </Button>
          <Button variant="outline" size="sm" onClick={() => onStop(med)}>
            Stop
          </Button>
        </div>
      )}
    </Card>
  );
}

function HistoryItem({ entry }: { entry: Change }) {
  return (
    <li className="border-l-4 border-border pl-3 text-base">
      <span className="font-semibold">{entry.recorded_at.slice(0, 10)}</span> — {entry.summary}
      {entry.reason ? <span className="italic text-muted-foreground"> ({entry.reason})</span> : ""}
    </li>
  );
}

export function Medications() {
  const { user } = useAuth();
  const isAdmin = user?.role === "admin";
  const { selected, picker } = usePersonPicker();
  const qc = useQueryClient();
  const [adding, setAdding] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);

  const { data, isLoading } = useQuery({
    queryKey: keys.medications(selected ?? -1),
    queryFn: () => api.get<{ regimen: Med[]; history: Change[] }>(`/api/people/${selected}/medications`),
    enabled: selected != null,
  });
  const regimen = data?.regimen ?? [];
  const history = data?.history ?? [];

  // Pack pickup schedule state (admin only)
  const [pickupCadence, setPickupCadence] = useState<"weekly" | "biweekly" | "monthly">("monthly");
  const [pickupDate, setPickupDate] = useState("");

  const { data: pickups } = useQuery({
    queryKey: keys.medPickups,
    queryFn: () => api.get<MedPickup[]>("/api/med-pickups"),
    enabled: isAdmin,
  });

  // Prefill form whenever selected person or loaded pickups change
  useEffect(() => {
    if (!pickups || selected == null) return;
    const row = pickups.find((p) => p.person_id === selected);
    if (row) {
      setPickupCadence(row.cadence);
      setPickupDate(row.next_pickup ?? "");
    } else {
      setPickupCadence("monthly");
      setPickupDate("");
    }
  }, [pickups, selected]);

  const savePickup = useApiMutation(
    () => api.put(`/api/people/${selected}/med-pickup`, { cadence: pickupCadence, next_pickup: pickupDate }),
    { success: "Pickup schedule saved", invalidate: [keys.medPickups, keys.today] },
  );

  const refresh = () => qc.invalidateQueries({ queryKey: ["medications"] });

  const addMed = useApiMutation(
    () =>
      api.post(`/api/people/${selected}/medications`, {
        name: form.name,
        dose: form.dose,
        slot: form.slot,
        purpose: form.purpose || null,
        prescriber: form.prescriber || null,
        reason: form.reason || null,
      }),
    { success: "Medication added", invalidate: [["medications"]], onDone: () => { setForm(EMPTY_FORM); setAdding(false); } },
  );

  // Dose/stop/note are recorded verbatim — keep the simple prompt flow (the app
  // never validates clinical values), just route feedback through toasts.
  async function changeDose(m: Med) {
    const nd = prompt(`New dose for ${m.name} (current: ${m.dose}).\nRecorded verbatim — the app does not check doses.`);
    if (!nd) return;
    const reason = prompt("Reason (optional, e.g. 'Dr. Lee reduced')") || null;
    try {
      await api.post(`/api/medications/${m.id}/dose`, { new_dose: nd, reason });
      notify.success("Dose change recorded");
      refresh();
    } catch (e) {
      notify.error(e);
    }
  }
  async function stopMed(m: Med) {
    const reason = prompt(`Stop ${m.name}? Reason (optional)`) || null;
    try {
      await api.post(`/api/medications/${m.id}/stop`, { reason });
      notify.success("Medication stopped");
      refresh();
    } catch (e) {
      notify.error(e);
    }
  }
  async function addNote() {
    const summary = window.prompt("Add a note to the medication history (recorded verbatim):");
    if (!summary) return;
    try {
      await api.post(`/api/people/${selected}/medications/note`, { summary });
      notify.success("Note added");
      refresh();
    } catch (e) {
      notify.error(e);
    }
  }

  const activeSlots = SLOTS.map(([key, label]) => [key, label, regimen.filter((m) => m.slot === key && m.active)] as const).filter(
    ([, , meds]) => meds.length > 0,
  );

  return (
    <div className="flex flex-col gap-6 p-6">
      <h2 className="font-display text-huge font-bold">Medications</h2>
      {picker}
      <p className="text-base italic text-muted-foreground">
        A personal record to share with your doctor or pharmacist — not medical advice.
      </p>

      {isAdmin && selected != null && (
        <Card className="flex max-w-xl flex-col gap-3 p-5">
          <h3 className="font-display text-big font-bold">Pack pickup</h3>
          <div className="flex flex-col gap-1">
            <Label htmlFor="pickup-cadence">Cadence</Label>
            <Select
              value={pickupCadence}
              onValueChange={(v) => setPickupCadence(v as "weekly" | "biweekly" | "monthly")}
            >
              <SelectTrigger id="pickup-cadence" aria-label="Pickup cadence">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="weekly">Weekly</SelectItem>
                <SelectItem value="biweekly">Biweekly</SelectItem>
                <SelectItem value="monthly">Monthly</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="flex flex-col gap-1">
            <Label htmlFor="pickup-date">Next pickup date</Label>
            <Input
              id="pickup-date"
              type="date"
              value={pickupDate}
              onChange={(e) => setPickupDate(e.target.value)}
              aria-label="Next pickup date"
            />
          </div>
          <Button
            onClick={() => savePickup.mutate()}
            disabled={savePickup.isPending}
            aria-label="Save pickup schedule"
          >
            Save
          </Button>
        </Card>
      )}

      {isLoading ? (
        <Skeleton className="h-32 w-full rounded-2xl" />
      ) : activeSlots.length === 0 ? (
        <EmptyState icon={Pill} title="No medications yet" hint={isAdmin ? "Add one below or scan a label." : undefined} />
      ) : (
        activeSlots.map(([key, label, meds]) => (
          <section key={key} className="flex flex-col gap-2">
            <h3 className="font-display text-big font-bold">{label}</h3>
            {meds.map((m) => (
              <MedCard key={m.id} med={m} isAdmin={isAdmin} onChangeDose={changeDose} onStop={stopMed} />
            ))}
          </section>
        ))
      )}

      {isAdmin && selected != null && <ScanReview personId={selected} onAdded={refresh} />}

      {isAdmin &&
        (adding ? (
          <Card className="flex max-w-xl flex-col gap-3 p-5">
            <h3 className="font-display text-big font-bold">Add a medication</h3>
            <Input placeholder="Name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} aria-label="Name" />
            <Input placeholder="Dose (e.g. 5 mg)" value={form.dose} onChange={(e) => setForm({ ...form, dose: e.target.value })} aria-label="Dose" />
            <Select value={form.slot} onValueChange={(v) => setForm({ ...form, slot: v })}>
              <SelectTrigger aria-label="Time of day">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {SLOTS.map(([k, l]) => (
                  <SelectItem key={k} value={k}>
                    {l}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Input placeholder="For (optional)" value={form.purpose} onChange={(e) => setForm({ ...form, purpose: e.target.value })} aria-label="Purpose" />
            <Input placeholder="Prescriber (optional)" value={form.prescriber} onChange={(e) => setForm({ ...form, prescriber: e.target.value })} aria-label="Prescriber" />
            <Input placeholder="Reason for the record (optional)" value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} aria-label="Reason" />
            <div className="flex gap-touch">
              <Button onClick={() => form.name && form.dose && addMed.mutate()} disabled={addMed.isPending}>
                <Plus /> Save medication
              </Button>
              <Button variant="ghost" onClick={() => setAdding(false)}>
                Cancel
              </Button>
            </div>
          </Card>
        ) : (
          <div className="flex flex-wrap gap-touch">
            <Button onClick={() => setAdding(true)}>
              <Plus /> Add medication
            </Button>
            <Button variant="outline" onClick={addNote}>
              <NotebookPen /> Add note
            </Button>
          </div>
        ))}

      <section className="flex flex-col gap-2">
        <h3 className="font-display text-big font-bold">Change history</h3>
        <ul className="flex flex-col gap-2">
          {history.map((h) => (
            <HistoryItem key={h.id} entry={h} />
          ))}
        </ul>
      </section>
    </div>
  );
}
