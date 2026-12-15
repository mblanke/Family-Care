// Big, accessible confirmation modal for destructive actions (never a toast).
// Same props as before; now backed by Radix Dialog with focus trap + Esc/overlay close.
import type { ReactNode } from "react";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";

export function ConfirmDialog({
  open,
  title,
  body,
  confirmLabel,
  cancelLabel = "Cancel",
  onConfirm,
  onCancel,
  altLabel,
  onAlt,
}: {
  open: boolean;
  title: string;
  body?: ReactNode;
  confirmLabel: string;
  cancelLabel?: string;
  onConfirm: () => void;
  onCancel: () => void;
  /** Optional middle choice, e.g. "Just this date" next to "Every month". */
  altLabel?: string;
  onAlt?: () => void;
}) {
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onCancel()}>
      <DialogContent aria-describedby={undefined}>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
        </DialogHeader>
        {body && <div className="text-big">{body}</div>}
        <DialogFooter className="gap-touch sm:flex-wrap sm:space-x-0">
          <Button variant="outline" onClick={onCancel}>
            {cancelLabel}
          </Button>
          {altLabel && onAlt && (
            <Button variant="outline" onClick={onAlt}>
              {altLabel}
            </Button>
          )}
          <Button variant="destructive" onClick={onConfirm}>
            {confirmLabel}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
