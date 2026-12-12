import { useState, useEffect, Fragment, lazy, Suspense } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus, NotebookPen, Pill, RotateCcw, X } from "lucide-react";
import { formatDate } from "../lib/format";
import { api } from "../api/client";
import { useAuth } from "../lib/auth";
import { usePersonPicker } from "../lib/personPicker";
import { keys, useApiMutation, useAppConfig } from "@/api/hooks";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState } from "@/components/EmptyState";
import { ErrorState } from "@/components/QueryState";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { PillboxToday } from "@/components/PillboxToday";
import { DoseChangeDialog, StopMedDialog, MedNoteDialog } from "@/components/MedDialogs";
import { SLOTS, QTY_OPTIONS, fmtQty } from "@/lib/med";

// Admin-only scan flow loads on demand (below the fold, never needed by parents).
const ScanReview = lazy(() => import("../admin/ScanReview").then((m) => ({ default: m.ScanReview })));
import type { MedPickup } from "../api/types";

interface Med {
  id: number;
  name: string;
  dose: string;
  slot: string;
  times: Record<string, number>; // slot key -> quantity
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

const DISCLAIMER_KEY = "fh.meds.disclaimer";
// Storage can be missing or throw (private mode, some test DOMs) — then the note just shows again.
function readFlag(k: string): boolean {
  try { return globalThis.localStorage?.getItem(k) === "1"; } catch { return false; }
}
function writeFlag(k: string) {
  try { globalThis.localStorage?.setItem(k, "1"); } catch { /* not remembered */ }
}
const EMPTY_FORM = { name: "", dose: "", slot: "morning", purpose: "", prescriber: "", reason: "" };

function HistoryItem({ entry }: { entry: Change }) {
  return (
    <li className="border-l-4 border-border pl-3 text-base">
      <span className="font-semibold">{formatDate(entry.recorded_at)}</span> — {entry.summary}
      {entry.reason ? <span className="italic text-muted-foreground"> ({entry.reason})</span> : ""}
    </li>
  );
}

export function Medications() {
  const { user } = useAuth();
  const isAdmin = user?.role === "admin";
  const { selected, picker } = usePersonPicker();
  const { data: appConfig } = useAppConfig();
  const qc = useQueryClient();
  const [adding, setAdding] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);
  // Said once, then remembered on this device.
  const [disclaimerSeen, setDisclaimerSeen] = useState(() => readFlag(DISCLAIMER_KEY));

  const { data, isLoading, isError, refetch } = useQuery({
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

  // Pillbox grid: set how many of a med are taken at each time, and resume a stopped med.
  const setTimes = useApiMutation(
    (v: { id: number; times: Record<string, number> }) =>
      api.put(`/api/medications/${v.id}/times`, { times: v.times }),
    { invalidate: [["medications"]] },
  );
  const resumeMed = useApiMutation((id: number) => api.post(`/api/medications/${id}/resume`), {
    success: "Medication resumed",
    invalidate: [["medications"]],
  });
  function setQty(m: Med, slot: string, qty: number) {
    const next = { ...m.times };
    if (qty > 0) next[slot] = qty;
    else delete next[slot];
    setTimes.mutate({ id: m.id, times: next });
  }

  // Dose/stop/note dialogs — values are recorded verbatim (the app never
  // validates clinical content), but entry now happens in proper dialogs.
  const [doseMed, setDoseMed] = useState<Med | null>(null);
  const [stopTarget, setStopTarget] = useState<Med | null>(null);
  const [noteOpen, setNoteOpen] = useState(false);

  const changeDose = useApiMutation(
    (v: { id: number; new_dose: string; reason: string | null }) =>
      api.post(`/api/medications/${v.id}/dose`, { new_dose: v.new_dose, reason: v.reason }),
    { success: "Dose change recorded", invalidate: [["medications"]], onDone: () => setDoseMed(null) },
  );
  const stopMed = useApiMutation(
    (v: { id: number; reason: string | null }) => api.post(`/api/medications/${v.id}/stop`, { reason: v.reason }),
    { success: "Medication stopped", invalidate: [["medications"]], onDone: () => setStopTarget(null) },
  );
  const addNote = useApiMutation(
    (summary: string) => api.post(`/api/people/${selected}/medications/note`, { summary }),
    { success: "Note added", invalidate: [["medications"]], onDone: () => setNoteOpen(false) },
  );

  const activeMeds = regimen.filter((m) => m.active);
  const stoppedMeds = regimen.filter((m) => !m.active);

  return (
    <div className="flex flex-col gap-6 p-6">
      <h2 className="font-display text-huge font-bold">Medications</h2>
      {picker}
      {!disclaimerSeen && (
        <div className="flex items-center gap-2">
          <p className="flex-1 text-base italic text-muted-foreground">
            A personal record to share with your doctor or pharmacist — not medical advice.
          </p>
          <Button
            variant="ghost"
            size="icon"
            aria-label="Got it, hide this note"
            onClick={() => { writeFlag(DISCLAIMER_KEY); setDisclaimerSeen(true); }}
          >
            <X />
          </Button>
        </div>
      )}

      {selected != null && <PillboxToday personId={selected} />}

      {isAdmin && selected != null && (
        <Card className="flex max-w-xl flex-col gap-3 p-5">
          <h3 className="font-display text-big font-bold">Pack pickup</h3>
          <div className="flex flex-col gap-1">
            <Label htmlFor="pickup-cadence">How often</Label>
            <Select
              value={pickupCadence}
              onValueChange={(v) => setPickupCadence(v as "weekly" | "biweekly" | "monthly")}
            >
              <SelectTrigger id="pickup-cadence">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="weekly">Weekly</SelectItem>
                <SelectItem value="biweekly">Every 2 weeks</SelectItem>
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
      ) : isError ? (
        <ErrorState onRetry={refetch} />
      ) : activeMeds.length === 0 ? (
        <EmptyState icon={Pill} title="No medications yet" hint={isAdmin ? "Add one below or scan a label." : undefined} />
      ) : (
        <Card className="p-4">
          {/* Phones: one stacked card per med — no horizontal scrolling. */}
          <div className="flex flex-col gap-4 md:hidden">
            {activeMeds.map((m) => (
              <div key={m.id} className="flex flex-col gap-2 border-b-2 border-border pb-4 last:border-b-0 last:pb-0">
                <p className="text-base font-semibold">
                  {m.name} <span className="font-normal text-muted-foreground">· {m.dose}</span>
                  {m.prn ? <span className="text-muted-foreground"> (as needed)</span> : ""}
                </p>
                <div className="grid grid-cols-1 gap-2 min-[420px]:grid-cols-2">
                  {SLOTS.map(([key, label]) => {
                    const qty = m.times[key] ?? 0;
                    return isAdmin ? (
                      <label key={key} className="flex items-center justify-between gap-2 rounded-xl bg-muted px-3 py-1">
                        <span className="text-base">{label}</span>
                        <Select value={String(qty)} onValueChange={(v) => setQty(m, key, Number(v))}>
                          <SelectTrigger className="w-16 justify-center" aria-label={`${m.name}: ${label}`}>
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {QTY_OPTIONS.map(([v, l]) => (
                              <SelectItem key={v} value={v}>{l}</SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </label>
                    ) : (
                      <div key={key} className="flex items-center justify-between gap-2 rounded-xl bg-muted px-3 py-2">
                        <span className="text-base">{label}</span>
                        <span className="text-big font-semibold">{qty ? fmtQty(qty) : "–"}</span>
                      </div>
                    );
                  })}
                </div>
                {isAdmin && (
                  <div className="flex gap-2">
                    <Button variant="outline" size="sm" onClick={() => setDoseMed(m)} aria-label={`Change dose of ${m.name}`}>
                      Dose
                    </Button>
                    <Button variant="outline" size="sm" onClick={() => setStopTarget(m)} aria-label={`Stop ${m.name}`}>
                      Stop
                    </Button>
                  </div>
                )}
              </div>
            ))}
          </div>

          {/* Tablets and up: the pillbox grid. */}
          <div
            className="hidden items-center gap-x-3 gap-y-1 md:grid"
            style={{ gridTemplateColumns: `minmax(9rem,1fr) repeat(${SLOTS.length}, auto)${isAdmin ? " auto" : ""}` }}
          >
            {/* header row */}
            <div />
            {SLOTS.map(([key, label]) => (
              <div key={key} className="px-1 text-center text-base font-bold">{label}</div>
            ))}
            {isAdmin && <div />}
            {/* one row per active med */}
            {activeMeds.map((m) => (
              <Fragment key={m.id}>
                <div className="truncate py-2 text-base font-semibold" title={`${m.name} — ${m.dose}`}>
                  {m.name} <span className="font-normal text-muted-foreground">· {m.dose}</span>
                  {m.prn ? <span className="text-muted-foreground"> (as needed)</span> : ""}
                </div>
                {SLOTS.map(([key, label]) => {
                  const qty = m.times[key] ?? 0;
                  return (
                    <div key={key} className="flex justify-center">
                      {isAdmin ? (
                        <Select value={String(qty)} onValueChange={(v) => setQty(m, key, Number(v))}>
                          <SelectTrigger className="w-16 justify-center" aria-label={`${m.name}: ${label}`}>
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {QTY_OPTIONS.map(([v, l]) => (
                              <SelectItem key={v} value={v}>{l}</SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      ) : (
                        <span className="w-16 text-center text-big font-semibold">{qty ? fmtQty(qty) : "–"}</span>
                      )}
                    </div>
                  );
                })}
                {isAdmin && (
                  <div className="flex justify-end gap-1">
                    <Button variant="ghost" size="sm" onClick={() => setDoseMed(m)} aria-label={`Change dose of ${m.name}`}>
                      Dose
                    </Button>
                    <Button variant="ghost" size="sm" onClick={() => setStopTarget(m)} aria-label={`Stop ${m.name}`}>
                      Stop
                    </Button>
                  </div>
                )}
              </Fragment>
            ))}
            {/* totals row */}
            <div className="border-t-2 border-border pt-2 text-base font-bold">Total / day</div>
            {SLOTS.map(([key]) => {
              const colTotal = activeMeds.reduce((s, m) => s + (m.times[key] ?? 0), 0);
              return (
                <div key={key} className="border-t-2 border-border pt-2 text-center text-base font-bold">
                  {colTotal ? fmtQty(colTotal) : "–"}
                </div>
              );
            })}
            {isAdmin && (
              <div className="border-t-2 border-border pt-2 text-right text-base font-bold text-primary">
                {fmtQty(activeMeds.reduce((s, m) => s + Object.values(m.times).reduce((a, b) => a + b, 0), 0))} pills
              </div>
            )}
          </div>
        </Card>
      )}

      {stoppedMeds.length > 0 && (
        <section className="flex flex-col gap-2">
          <h3 className="font-display text-big font-bold text-muted-foreground">Stopped</h3>
          {stoppedMeds.map((m) => (
            <Card key={m.id} className="flex items-center gap-3 p-3 text-muted-foreground">
              <span className="flex-1 truncate text-base font-semibold">
                {m.name} <span className="font-normal text-muted-foreground">· {m.dose}</span>
              </span>
              {isAdmin && (
                <Button variant="outline" size="sm" onClick={() => resumeMed.mutate(m.id)} disabled={resumeMed.isPending}>
                  <RotateCcw /> Resume
                </Button>
              )}
            </Card>
          ))}
        </section>
      )}

      {/* Scan needs the vision router — hide the whole section when it's not configured. */}
      {isAdmin && selected != null && appConfig?.scan_enabled !== false && (
        <Suspense fallback={<Skeleton className="h-24 w-full rounded-2xl" />}>
          <ScanReview personId={selected} onAdded={refresh} />
        </Suspense>
      )}

      {isAdmin &&
        (adding ? (
          <Card className="flex max-w-xl flex-col gap-3 p-5">
            <h3 className="font-display text-big font-bold">Add a medication</h3>
            {([
              ["name", "Name", ""],
              ["dose", "Dose", "e.g. 5 mg"],
            ] as const).map(([k, label, hint]) => (
              <div key={k} className="flex flex-col gap-1">
                <Label htmlFor={`med-${k}`}>{label}</Label>
                <Input id={`med-${k}`} placeholder={hint} value={form[k]} onChange={(e) => setForm({ ...form, [k]: e.target.value })} />
              </div>
            ))}
            <div className="flex flex-col gap-1">
              <Label htmlFor="med-slot">Time of day</Label>
              <Select value={form.slot} onValueChange={(v) => setForm({ ...form, slot: v })}>
                <SelectTrigger id="med-slot">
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
            </div>
            {([
              ["purpose", "What it's for (optional)"],
              ["prescriber", "Prescriber (optional)"],
              ["reason", "Reason for the record (optional)"],
            ] as const).map(([k, label]) => (
              <div key={k} className="flex flex-col gap-1">
                <Label htmlFor={`med-${k}`}>{label}</Label>
                <Input id={`med-${k}`} value={form[k]} onChange={(e) => setForm({ ...form, [k]: e.target.value })} />
              </div>
            ))}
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
            <Button variant="outline" onClick={() => setNoteOpen(true)}>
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

      <DoseChangeDialog
        med={doseMed}
        busy={changeDose.isPending}
        onClose={() => setDoseMed(null)}
        onSubmit={(new_dose, reason) => doseMed && changeDose.mutate({ id: doseMed.id, new_dose, reason })}
      />
      <StopMedDialog
        med={stopTarget}
        busy={stopMed.isPending}
        onClose={() => setStopTarget(null)}
        onSubmit={(reason) => stopTarget && stopMed.mutate({ id: stopTarget.id, reason })}
      />
      <MedNoteDialog
        open={noteOpen}
        busy={addNote.isPending}
        onClose={() => setNoteOpen(false)}
        onSubmit={(summary) => addNote.mutate(summary)}
      />
    </div>
  );
}
