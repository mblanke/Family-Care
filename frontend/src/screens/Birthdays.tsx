// Birthdays.tsx — list + add/delete (admin/family)
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { motion } from "framer-motion";
import { Cake, Plus, Trash2 } from "lucide-react";
import { api } from "../api/client";
import type { Birthday } from "../api/types";
import { keys, useApiMutation } from "@/api/hooks";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card } from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState } from "@/components/EmptyState";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { staggerContainer, fadeUpItem, usePrefersReducedMotion } from "@/lib/motion";

const MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

function formatDate(b: Birthday): string {
  return new Date(b.year ?? 2000, b.month - 1, b.day).toLocaleDateString(undefined, {
    month: "long",
    day: "numeric",
  });
}

function BirthdayRow({ b, canEdit, onDelete }: { b: Birthday; canEdit: boolean; onDelete: (b: Birthday) => void }) {
  const turns = b.year ? new Date().getFullYear() - b.year : null;
  return (
    <motion.li variants={fadeUpItem}>
      <Card className="flex items-center gap-4 p-4">
        <Cake className="h-7 w-7 shrink-0 text-primary" aria-hidden />
        <span className="flex-1 text-big">
          {b.name} — {formatDate(b)}
          {b.year ? ` ${b.year}` : ""}
          {turns != null ? <span className="font-semibold text-highlight"> · turns {turns}</span> : ""}
        </span>
        {canEdit && (
          <Button variant="ghost" size="icon" onClick={() => onDelete(b)} aria-label={`Delete ${b.name}`}>
            <Trash2 />
          </Button>
        )}
      </Card>
    </motion.li>
  );
}

const EMPTY_FORM = { name: "", month: 1, day: 1, year: "" as number | "" };

export function Birthdays({ canEdit }: { canEdit: boolean }) {
  const reduced = usePrefersReducedMotion();
  const [form, setForm] = useState(EMPTY_FORM);
  const [toDelete, setToDelete] = useState<Birthday | null>(null);

  const { data: list, isLoading } = useQuery({
    queryKey: keys.birthdays,
    queryFn: () => api.get<Birthday[]>("/api/birthdays"),
  });

  const add = useApiMutation(
    (f: typeof EMPTY_FORM) =>
      api.post("/api/birthdays", {
        name: f.name.trim(),
        month: f.month,
        day: f.day,
        year: f.year === "" ? null : f.year,
      }),
    {
      success: "Birthday added",
      invalidate: [keys.birthdays],
      onDone: () => setForm(EMPTY_FORM),
    },
  );

  const remove = useApiMutation((b: Birthday) => api.delete(`/api/birthdays/${b.id}`), {
    success: "Birthday removed",
    invalidate: [keys.birthdays],
    onDone: () => setToDelete(null),
  });

  return (
    <div className="flex flex-col gap-6 p-6">
      <h2 className="font-display text-huge font-bold">Birthdays</h2>

      {isLoading ? (
        <div className="flex flex-col gap-3">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-20 w-full rounded-2xl" />
          ))}
        </div>
      ) : (list?.length ?? 0) === 0 ? (
        <EmptyState
          icon={Cake}
          title="No birthdays yet"
          hint={canEdit ? "Add the first birthday below." : "Birthdays will show up here."}
        />
      ) : (
        <motion.ul
          className="flex flex-col gap-3"
          variants={staggerContainer}
          initial={reduced ? false : "hidden"}
          animate="show"
        >
          {list!.map((b) => (
            <BirthdayRow key={b.id} b={b} canEdit={canEdit} onDelete={setToDelete} />
          ))}
        </motion.ul>
      )}

      {canEdit && (
        <Card className="flex max-w-xl flex-col gap-3 p-5">
          <h3 className="font-display text-big font-bold">Add a birthday</h3>
          <Input
            placeholder="Name"
            value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
            aria-label="Name"
          />
          <div className="flex gap-3">
            <Select
              value={String(form.month)}
              onValueChange={(v) => setForm({ ...form, month: Number(v) })}
            >
              <SelectTrigger className="flex-1" aria-label="Month">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {MONTHS.map((m, i) => (
                  <SelectItem key={m} value={String(i + 1)}>
                    {m}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Input
              type="number"
              className="w-24"
              placeholder="Day"
              value={form.day}
              min={1}
              max={31}
              onChange={(e) => setForm({ ...form, day: Number(e.target.value) })}
              aria-label="Day"
            />
            <Input
              type="number"
              className="w-32"
              placeholder="Year (optional)"
              value={form.year}
              min={1900}
              max={2030}
              onChange={(e) => setForm({ ...form, year: e.target.value === "" ? "" : Number(e.target.value) })}
              aria-label="Year (optional)"
            />
          </div>
          <Button onClick={() => form.name.trim() && add.mutate(form)} disabled={add.isPending}>
            <Plus /> Add birthday
          </Button>
        </Card>
      )}

      <ConfirmDialog
        open={!!toDelete}
        title="Remove birthday?"
        body={toDelete?.name}
        confirmLabel="Remove"
        onConfirm={() => toDelete && remove.mutate(toDelete)}
        onCancel={() => setToDelete(null)}
      />
    </div>
  );
}
