// BpLog.tsx — blood-pressure log. CLINICAL NEUTRALITY preserved: no red/green,
// no thresholds, no "normal" bands. Status (within/above/below a doctor target)
// shows only when a target exists, in neutral words.
import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { Minus, Plus, HeartPulse, Printer, Check, Trash2 } from "lucide-react";
import { api } from "../api/client";
import { keys, useApiMutation } from "@/api/hooks";
import { usePersonPicker } from "../lib/personPicker";
import { useAuth } from "../lib/auth";
import { notify } from "@/lib/toast";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { BpChart } from "../components/BpChart";
import { EmptyState } from "@/components/EmptyState";
import { ErrorState } from "@/components/QueryState";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { formatDateTime } from "@/lib/format";
import { cn } from "@/lib/utils";

interface Reading {
  id: number;
  systolic: number;
  diastolic: number;
  pulse: number | null;
  taken_at: string;
  note: string | null;
  status: { systolic: string; diastolic: string } | null;
  recorded_by?: number | null;
}
interface Target {
  sys_low: number;
  sys_high: number;
  dia_low: number;
  dia_high: number;
  doctor_label: string;
}

/** Plausible entry ranges — a typo guard, not a clinical judgment. */
export const BP_RANGE = { sys: [60, 260], dia: [30, 160], pulse: [30, 220] } as const;
type Field = keyof typeof BP_RANGE;
// +/- on an empty field starts here, so a tap never lands on 1.
const STEP_SEED: Record<Field, number> = { sys: 120, dia: 80, pulse: 70 };

/** "" → null (not entered); otherwise the whole number, or NaN when it isn't one. */
function parse(v: string): number | null {
  return v.trim() === "" ? null : /^\d+$/.test(v.trim()) ? Number(v) : NaN;
}
export function inRange(field: Field, v: string): boolean {
  const n = parse(v);
  const [lo, hi] = BP_RANGE[field];
  return n != null && n >= lo && n <= hi;
}

function Stepper({ field, label, value, set }: { field: Field; label: string; value: string; set: (v: string) => void }) {
  const n = parse(value);
  const bad = value.trim() !== "" && !inRange(field, value);
  const step = (d: number) => set(String(n == null || Number.isNaN(n) ? STEP_SEED[field] : n + d));
  const id = `bp-${field}`;
  return (
    <div className="flex flex-col items-center gap-2">
      <Label htmlFor={id} className="text-base font-bold">{label}</Label>
      <div className="flex items-center gap-2">
        <Button variant="outline" size="icon" onClick={() => step(-1)} aria-label={`${label} decrease`}>
          <Minus />
        </Button>
        <Input
          id={id}
          inputMode="numeric"
          pattern="[0-9]*"
          maxLength={3}
          value={value}
          onChange={(e) => set(e.target.value.replace(/[^0-9]/g, ""))}
          aria-invalid={bad}
          className="w-[4.5ch] min-w-[3.5ch] px-1 text-center font-display text-huge tabular-nums"
        />
        <Button variant="outline" size="icon" onClick={() => step(1)} aria-label={`${label} increase`}>
          <Plus />
        </Button>
      </div>
      {bad && (
        <p className="text-base text-destructive" role="alert">
          Check this number ({BP_RANGE[field][0]}–{BP_RANGE[field][1]})
        </p>
      )}
    </div>
  );
}

function ReadingRow({ r, onDelete }: { r: Reading; onDelete?: (r: Reading) => void }) {
  return (
    <Card className="flex flex-wrap items-center gap-3 p-3 text-big">
      <span className="font-bold tabular-nums">
        {r.systolic}/{r.diastolic}
      </span>
      {r.pulse != null && (
        <span className="inline-flex items-center gap-1 text-base text-muted-foreground">
          <HeartPulse className="h-5 w-5" /> {r.pulse}
        </span>
      )}
      <span className="text-base text-muted-foreground">{formatDateTime(r.taken_at)}</span>
      {r.status != null && (
        <span className="text-base italic text-muted-foreground">
          systolic {r.status.systolic} target · diastolic {r.status.diastolic} target
        </span>
      )}
      {onDelete && (
        <Button variant="ghost" size="sm" className="ml-auto" onClick={() => onDelete(r)}
          aria-label={`Delete reading ${r.systolic}/${r.diastolic}`}>
          <Trash2 />
        </Button>
      )}
    </Card>
  );
}

const RANGE_OPTIONS: [number, string][] = [
  [30, "30 days"],
  [90, "90 days"],
  [0, "All"],
];

export function BpLog() {
  const { user } = useAuth();
  const isAdmin = user?.role === "admin";
  const { people, selected, picker } = usePersonPicker();
  const [days, setDays] = useState(30);
  const [showPulse, setShowPulse] = useState(false);
  // Start empty: a prefilled 120/80 could be saved in one tap without measuring anything.
  const [sys, setSys] = useState("");
  const [dia, setDia] = useState("");
  const [pulse, setPulse] = useState("");
  const [toDelete, setToDelete] = useState<Reading | null>(null);
  const ready = inRange("sys", sys) && inRange("dia", dia) && (pulse.trim() === "" || inRange("pulse", pulse));
  const who = selected != null && selected === user?.person_id ? "you" : people.find((p) => p.id === selected)?.name;

  // Target form state (admin only)
  const [tSysLow, setTSysLow] = useState("");
  const [tSysHigh, setTSysHigh] = useState("");
  const [tDiaLow, setTDiaLow] = useState("");
  const [tDiaHigh, setTDiaHigh] = useState("");
  const [tLabel, setTLabel] = useState("");

  const { data, isError, refetch } = useQuery({
    queryKey: keys.bp(selected ?? -1, days),
    queryFn: () => api.get<{ readings: Reading[]; target: Target | null }>(`/api/people/${selected}/bp?days=${days}`),
    enabled: selected != null,
  });
  const readings = data?.readings ?? [];
  const target = data?.target ?? null;

  // Prefill the admin target form when a target loads.
  useEffect(() => {
    if (target) {
      setTSysLow(String(target.sys_low));
      setTSysHigh(String(target.sys_high));
      setTDiaLow(String(target.dia_low));
      setTDiaHigh(String(target.dia_high));
      setTLabel(target.doctor_label);
    }
  }, [target]);

  const log = useApiMutation(
    () =>
      api.post<Reading>(`/api/people/${selected}/bp`, {
        systolic: Number(sys),
        diastolic: Number(dia),
        pulse: pulse.trim() === "" ? null : Number(pulse),
      }),
    { invalidate: [["bp"]] },
  );
  const remove = useApiMutation((id: number) => api.delete(`/api/bp/${id}`), {
    invalidate: [["bp"]],
    onDone: () => setToDelete(null),
  });

  function save() {
    const saved = `${sys}/${dia}${who ? ` for ${who}` : ""}`;
    log.mutate(undefined, {
      onSuccess: (r) => {
        setSys(""); setDia(""); setPulse("");
        toast.success(`Saved ${saved}`, {
          duration: 10_000,
          action: { label: "Undo", onClick: () => remove.mutate((r as Reading).id, { onSuccess: () => toast.success("Reading undone") }) },
        });
      },
    });
  }
  const saveTarget = useApiMutation(
    (body: object) => api.put(`/api/people/${selected}/bp/target`, body),
    { success: "Target saved", invalidate: [["bp"]] },
  );

  function handleSaveTarget() {
    if (tLabel.trim() === "") return notify.error(new Error("Doctor / clinic label is required."));
    const nums = [tSysLow, tSysHigh, tDiaLow, tDiaHigh].map(Number);
    if (nums.some((n, i) => !([tSysLow, tSysHigh, tDiaLow, tDiaHigh][i]) || isNaN(n))) {
      return notify.error(new Error("All four range values are required and must be numbers."));
    }
    saveTarget.mutate({
      sys_low: nums[0],
      sys_high: nums[1],
      dia_low: nums[2],
      dia_high: nums[3],
      doctor_label: tLabel.trim(),
    });
  }

  return (
    <div className="flex flex-col gap-6 p-6">
      <h2 className="font-display text-huge font-bold">Blood pressure</h2>
      {picker}

      {/* Entry */}
      <Card className="flex flex-wrap items-end justify-center gap-6 p-5 sm:justify-start">
        <Stepper field="sys" label="Top (systolic)" value={sys} set={setSys} />
        <Stepper field="dia" label="Bottom (diastolic)" value={dia} set={setDia} />
        <Stepper field="pulse" label="Pulse (optional)" value={pulse} set={setPulse} />
        <Button onClick={save} disabled={selected == null || !ready || log.isPending} className="w-full whitespace-normal sm:w-auto">
          <Plus /> {ready ? `Save ${sys}/${dia}${who ? ` for ${who}` : ""}` : "Save reading"}
        </Button>
      </Card>

      {/* Range + pulse toggle + export */}
      <div className="flex flex-wrap items-center gap-touch">
        <div className="inline-flex gap-1 rounded-2xl bg-muted p-1" role="group" aria-label="Time range">
          {RANGE_OPTIONS.map(([d, label]) => (
            <button
              key={d}
              onClick={() => setDays(d)}
              aria-pressed={days === d}
              className={cn(
                "rounded-xl px-4 text-base font-bold transition-colors",
                days === d ? "bg-card text-primary shadow-card" : "text-muted-foreground",
              )}
            >
              {label}
            </button>
          ))}
        </div>
        <Label className="flex min-h-touch cursor-pointer items-center gap-3 text-base">
          <Switch checked={showPulse} onCheckedChange={setShowPulse} aria-label="Show pulse" />
          Show pulse
        </Label>
        <Button asChild variant="outline" size="sm" className="sm:ml-auto">
          <a href={`/api/people/${selected}/bp/export?days=${days || 90}`} target="_blank" rel="noopener">
            <Printer /> Print / Save PDF
          </a>
        </Button>
      </div>

      {isError ? (
        <ErrorState onRetry={refetch} />
      ) : (
        <BpChart readings={readings} target={target} showPulse={showPulse} />
      )}

      {isAdmin && (
        <Card className="flex flex-col gap-4 p-5">
          <h3 className="font-display text-big font-bold">Doctor&apos;s target (optional)</h3>
          <p className="text-base text-muted-foreground">
            Enter the range your doctor gave — readings are then shown as within / above / below it. Not the app
            deciding what&apos;s normal.
          </p>
          <div className="flex flex-wrap items-end gap-4">
            {[
              ["Systolic low", tSysLow, setTSysLow],
              ["Systolic high", tSysHigh, setTSysHigh],
              ["Diastolic low", tDiaLow, setTDiaLow],
              ["Diastolic high", tDiaHigh, setTDiaHigh],
            ].map(([lbl, val, setter]) => (
              <Label key={lbl as string} className="flex flex-col gap-1 text-base">
                {lbl as string}
                <Input
                  type="number"
                  className="w-28 text-center"
                  value={val as string}
                  onChange={(e) => (setter as (s: string) => void)(e.target.value)}
                  aria-label={lbl as string}
                />
              </Label>
            ))}
            <Label className="flex flex-col gap-1 text-base">
              Doctor / clinic label
              <Input
                className="w-56"
                value={tLabel}
                onChange={(e) => setTLabel(e.target.value)}
                placeholder="e.g. Dr. Lee"
                aria-label="Doctor or clinic label"
              />
            </Label>
          </div>
          <div>
            <Button onClick={handleSaveTarget} disabled={saveTarget.isPending}>
              <Check /> Save target
            </Button>
          </div>
        </Card>
      )}

      <section className="flex flex-col gap-2">
        <h3 className="font-display text-big font-bold">Recent readings</h3>
        {readings.length === 0 && !isError ? (
          <EmptyState
            icon={HeartPulse}
            title="No readings yet"
            hint="Save the first reading above — the chart fills in as you go."
          />
        ) : (
          <ul className="flex flex-col gap-2">
            {readings.map((r) => (
              <ReadingRow
                key={r.id}
                r={r}
                // Parents may only delete readings they logged (the server enforces it too).
                onDelete={user?.role !== "parent" || r.recorded_by === user?.id ? setToDelete : undefined}
              />
            ))}
          </ul>
        )}
      </section>

      <ConfirmDialog
        open={!!toDelete}
        title="Delete this reading?"
        body={toDelete ? `${toDelete.systolic}/${toDelete.diastolic} · ${formatDateTime(toDelete.taken_at)}` : undefined}
        confirmLabel="Delete"
        onConfirm={() => toDelete && remove.mutate(toDelete.id, { onSuccess: () => toast.success("Reading deleted") })}
        onCancel={() => setToDelete(null)}
      />
    </div>
  );
}
