// Medication record dialogs — replace the old native prompt() flow with proper
// large-target dialogs. Values are still recorded verbatim: the app never
// validates clinical content, it only requires that required fields aren't blank.
import { useEffect, useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

interface MedLite {
  id: number;
  name: string;
  dose: string;
}

export function DoseChangeDialog({
  med,
  onSubmit,
  onClose,
  busy,
}: {
  med: MedLite | null;
  onSubmit: (newDose: string, reason: string | null) => void;
  onClose: () => void;
  busy?: boolean;
}) {
  const [dose, setDose] = useState("");
  const [reason, setReason] = useState("");
  const [touched, setTouched] = useState(false);
  // Prefill with the current dose each time a med is picked — editing beats retyping.
  useEffect(() => {
    setDose(med?.dose ?? "");
    setReason("");
    setTouched(false);
  }, [med]);

  const missing = dose.trim() === "";
  function submit() {
    setTouched(true);
    if (missing) return;
    onSubmit(dose.trim(), reason.trim() || null);
  }

  return (
    <Dialog open={med != null} onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Change dose — {med?.name}</DialogTitle>
          <DialogDescription>
            Recorded verbatim for your records — the app does not check doses.
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-4">
          <div className="flex flex-col gap-1">
            <Label htmlFor="dose-new">New dose</Label>
            <Input
              id="dose-new"
              autoFocus
              value={dose}
              onChange={(e) => setDose(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && submit()}
              placeholder={`Current: ${med?.dose ?? ""}`}
            />
            {touched && missing && (
              <p className="text-base font-semibold text-destructive" role="alert">
                Enter the new dose.
              </p>
            )}
          </div>
          <div className="flex flex-col gap-1">
            <Label htmlFor="dose-reason">Reason (optional)</Label>
            <Input
              id="dose-reason"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && submit()}
              placeholder="e.g. Dr. Lee reduced"
            />
          </div>
        </div>
        <DialogFooter className="gap-touch">
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={submit} disabled={busy}>
            Record dose change
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function StopMedDialog({
  med,
  onSubmit,
  onClose,
  busy,
}: {
  med: MedLite | null;
  onSubmit: (reason: string | null) => void;
  onClose: () => void;
  busy?: boolean;
}) {
  const [reason, setReason] = useState("");
  useEffect(() => setReason(""), [med]);

  return (
    <Dialog open={med != null} onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Stop {med?.name}?</DialogTitle>
          <DialogDescription>
            It moves to the Stopped list and can be resumed anytime.
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-1">
          <Label htmlFor="stop-reason">Reason (optional)</Label>
          <Input
            id="stop-reason"
            autoFocus
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && onSubmit(reason.trim() || null)}
            placeholder="e.g. course finished"
          />
        </div>
        <DialogFooter className="gap-touch">
          <Button variant="outline" onClick={onClose}>
            Keep taking it
          </Button>
          <Button variant="destructive" onClick={() => onSubmit(reason.trim() || null)} disabled={busy}>
            Stop medication
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function MedNoteDialog({
  open,
  onSubmit,
  onClose,
  busy,
}: {
  open: boolean;
  onSubmit: (summary: string) => void;
  onClose: () => void;
  busy?: boolean;
}) {
  const [summary, setSummary] = useState("");
  const [touched, setTouched] = useState(false);
  useEffect(() => {
    if (open) {
      setSummary("");
      setTouched(false);
    }
  }, [open]);

  const missing = summary.trim() === "";
  function submit() {
    setTouched(true);
    if (missing) return;
    onSubmit(summary.trim());
  }

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Add a note to the history</DialogTitle>
          <DialogDescription>Recorded verbatim in the medication change history.</DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-1">
          <Label htmlFor="med-note">Note</Label>
          <Textarea
            id="med-note"
            autoFocus
            rows={3}
            value={summary}
            onChange={(e) => setSummary(e.target.value)}
            placeholder="e.g. Pharmacist said to take with food"
          />
          {touched && missing && (
            <p className="text-base font-semibold text-destructive" role="alert">
              Write the note first.
            </p>
          )}
        </div>
        <DialogFooter className="gap-touch">
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={submit} disabled={busy}>
            Add note
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
