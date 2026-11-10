// BpLog.tsx — blood-pressure log. CLINICAL NEUTRALITY preserved: no red/green,
// no thresholds, no "normal" bands. Status (within/above/below a doctor target)
// shows only when a target exists, in neutral words.
import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Minus, Plus, HeartPulse, Printer, Check } from "lucide-react";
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
import { cn } from "@/lib/utils";

interface Reading {
  id: number;
  systolic: number;
  diastolic: number;
  pulse: number | null;
  taken_at: string;
  note: string | null;
  status: { systolic: string; diastolic: string } | null;
}
interface Target {
  sys_low: number;
  sys_high: number;
  dia_low: number;
  dia_high: number;
  doctor_label: string;
}

function Stepper({ label, value, set }: { label: string; value: number; set: (n: number) => void }) {
  return (
    <div className="flex flex-col items-center gap-2">
      <span className="text-base font-bold">{label}</span>
      <div className="flex items-center gap-2">
        <Button variant="outline" size="icon" onClick={() => set(value - 1)} aria-label={`${label} decrease`}>
          <Minus />
        </Button>
        <span className="w-16 text-center font-display text-huge tabular-nums" aria-live="polite">
          {value}
        </span>
        <Button variant="outline" size="icon" onClick={() => set(value + 1)} aria-label={`${label} increase`}>
          <Plus />
        </Button>
      </div>
    </div>
  );
}

function ReadingRow({ r }: { r: Reading }) {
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
      <span className="text-base text-muted-foreground">{r.taken_at.slice(0, 10)}</span>
      {r.status != null && (
        <span className="text-base italic text-muted-foreground">
          systolic {r.status.systolic} target · diastolic {r.status.diastolic} target
        </span>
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
  const { selected, picker } = usePersonPicker();
  const [days, setDays] = useState(30);
  const [showPulse, setShowPulse] = useState(false);
  const [sys, setSys] = useState(120);
  const [dia, setDia] = useState(80);
  const [pulse, setPulse] = useState(70);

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
    () => api.post(`/api/people/${selected}/bp`, { systolic: sys, diastolic: dia, pulse }),
    { success: "Reading saved", invalidate: [["bp"]] },
  );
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
      <Card className="flex flex-wrap items-end gap-6 p-5">
        <Stepper label="Top (systolic)" value={sys} set={setSys} />
        <Stepper label="Bottom (diastolic)" value={dia} set={setDia} />
        <Stepper label="Pulse" value={pulse} set={setPulse} />
        <Button onClick={() => log.mutate()} disabled={selected == null || log.isPending}>
          <Plus /> Save reading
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
        <Label className="ml-2 flex items-center gap-3 text-base">
          <Switch checked={showPulse} onCheckedChange={setShowPulse} aria-label="Show pulse" />
          Show pulse
        </Label>
        <Button asChild variant="outline" size="sm" className="ml-auto">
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
              <ReadingRow key={r.id} r={r} />
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
