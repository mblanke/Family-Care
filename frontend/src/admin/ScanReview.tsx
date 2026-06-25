import { useState } from "react";
import { Camera, Plus, Loader2 } from "lucide-react";
import { api } from "../api/client";
import { notify } from "@/lib/toast";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

interface Cand {
  name: string;
  dose: string;
  times: Record<string, number>; // slot key -> quantity
  prescriber: string | null;
}

const SLOTS: [string, string][] = [
  ["morning", "Breakfast"],
  ["noon", "Lunch"],
  ["evening", "Dinner"],
  ["bedtime", "Nighttime"],
];
const QTY_OPTIONS: [string, string][] = [
  ["0", "–"], ["0.5", "½"], ["1", "1"], ["1.5", "1½"], ["2", "2"], ["3", "3"],
];

export function ScanReview({ personId, onAdded }: { personId: number; onAdded: () => void }) {
  const [scanId, setScanId] = useState<string | null>(null);
  const [rows, setRows] = useState<Cand[]>([]);
  const [keepPhoto, setKeepPhoto] = useState(false);
  const [busy, setBusy] = useState(false);

  async function onFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setBusy(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await fetch(`/api/people/${personId}/medications/scan`, {
        method: "POST",
        credentials: "include",
        body: fd,
      });
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).detail ?? "Scan failed");
      const data = await res.json();
      setScanId(data.scan_id);
      setRows(data.candidates);
    } catch (x) {
      notify.error(x, "Couldn't read the label — you can still type it in manually.");
    } finally {
      setBusy(false);
    }
  }

  const edit = (i: number, patch: Partial<Cand>) =>
    setRows((rs) => rs.map((r, j) => (j === i ? { ...r, ...patch } : r)));

  function setQty(i: number, slot: string, qty: number) {
    setRows((rs) =>
      rs.map((r, j) => {
        if (j !== i) return r;
        const times = { ...r.times };
        if (qty > 0) times[slot] = qty;
        else delete times[slot];
        return { ...r, times };
      }),
    );
  }

  async function addRow(i: number) {
    const r = rows[i];
    try {
      await api.post(`/api/people/${personId}/medications`, {
        name: r.name,
        dose: r.dose,
        times: r.times,
        prescriber: r.prescriber || null,
        scan_id: scanId,
        keep_photo: keepPhoto,
      });
      notify.success(`Added ${r.name}`);
      setRows((rs) => rs.filter((_, j) => j !== i));
      onAdded();
    } catch (x) {
      notify.error(x);
    }
  }

  return (
    <Card className="flex flex-col gap-3 p-5">
      <Button asChild variant="secondary" className="w-fit cursor-pointer">
        <label>
          <Camera /> Scan label
          <input aria-label="Scan label" type="file" accept="image/*" capture="environment" className="hidden" onChange={onFile} />
        </label>
      </Button>

      {busy && (
        <p className="inline-flex items-center gap-2 text-big text-muted-foreground">
          <Loader2 className="h-6 w-6 animate-spin" /> Reading the label…
        </p>
      )}

      {rows.length > 0 && (
        <p className="text-base italic text-muted-foreground">
          Check each line — and the times/counts — against the label before adding. The scan can misread; nothing is
          saved until you press Add.
        </p>
      )}

      {rows.map((r, i) => (
        <Card key={i} className="flex flex-col gap-2 p-3">
          <Input aria-label="Medication name" value={r.name} onChange={(e) => edit(i, { name: e.target.value })} />
          <Input aria-label="Dose" value={r.dose} onChange={(e) => edit(i, { dose: e.target.value })} />
          <div className="grid grid-cols-4 gap-2">
            {SLOTS.map(([key, label]) => (
              <div key={key} className="flex flex-col items-center gap-1">
                <span className="text-base font-semibold">{label}</span>
                <Select value={String(r.times[key] ?? 0)} onValueChange={(v) => setQty(i, key, Number(v))}>
                  <SelectTrigger className="w-16 justify-center" aria-label={`${r.name || "medication"}: ${label}`}>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {QTY_OPTIONS.map(([v, l]) => (
                      <SelectItem key={v} value={v}>{l}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            ))}
          </div>
          <Input
            aria-label="Prescriber"
            placeholder="Prescriber"
            value={r.prescriber ?? ""}
            onChange={(e) => edit(i, { prescriber: e.target.value })}
          />
          <Button onClick={() => addRow(i)}>
            <Plus /> Add to regimen
          </Button>
        </Card>
      ))}

      {rows.length > 0 && (
        <Label className="flex items-center gap-3 text-base">
          <Checkbox checked={keepPhoto} onCheckedChange={(v) => setKeepPhoto(v === true)} />
          Keep photo with these entries
        </Label>
      )}
    </Card>
  );
}
