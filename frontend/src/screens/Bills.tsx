import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Receipt, Trash2, Plus } from "lucide-react";
import { api } from "../api/client";
import { useAuth } from "../lib/auth";
import { keys, useApiMutation } from "@/api/hooks";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { EmptyState } from "../components/EmptyState";
import type { Bill } from "../api/types";

const MONTH_NAMES = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

function ordinal(n: number): string {
  const s = ["th", "st", "nd", "rd"];
  const v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
}

function dayLabel(b: Bill): string {
  const start = ordinal(b.due_day_start);
  if (b.due_day_end != null) return `${start}–${ordinal(b.due_day_end)}`;
  return start;
}

const EMPTY_FORM = {
  name: "",
  holder: "",
  cadence: "monthly" as "monthly" | "annual",
  month: "" as string,
  due_day_start: "" as string,
  due_day_end: "" as string,
};

function BillCard({
  bill,
  isAdmin,
  onDelete,
}: {
  bill: Bill;
  isAdmin: boolean;
  onDelete: (b: Bill) => void;
}) {
  return (
    <Card className="flex flex-col gap-2 p-4">
      <div className="flex items-center gap-3">
        <span className="flex-1 text-big font-bold">{bill.name}</span>
        {isAdmin && (
          <Button
            variant="ghost"
            size="sm"
            onClick={() => onDelete(bill)}
            aria-label={`Delete ${bill.name}`}
          >
            <Trash2 className="h-4 w-4" />
          </Button>
        )}
      </div>
      {bill.holder && (
        <p className="text-base text-muted-foreground">{bill.holder}</p>
      )}
      <p className="text-base">
        Due: {dayLabel(bill)}
        {bill.cadence === "annual" && bill.month != null
          ? ` of ${MONTH_NAMES[bill.month - 1]}`
          : ""}
      </p>
    </Card>
  );
}

export function Bills() {
  const { user } = useAuth();
  const isAdmin = user?.role === "admin";
  const [toDelete, setToDelete] = useState<Bill | null>(null);
  const [form, setForm] = useState(EMPTY_FORM);

  const { data: list, isLoading } = useQuery({
    queryKey: keys.bills,
    queryFn: () => api.get<Bill[]>("/api/bills"),
  });

  const add = useApiMutation(
    (f: typeof EMPTY_FORM) =>
      api.post("/api/bills", {
        name: f.name,
        holder: f.holder || null,
        cadence: f.cadence,
        month: f.cadence === "annual" && f.month ? Number(f.month) : null,
        due_day_start: Number(f.due_day_start),
        due_day_end: f.due_day_end ? Number(f.due_day_end) : null,
      }),
    {
      success: "Bill added",
      invalidate: [keys.bills],
      onDone: () => setForm(EMPTY_FORM),
    },
  );

  const remove = useApiMutation((b: Bill) => api.delete(`/api/bills/${b.id}`), {
    success: "Bill removed",
    invalidate: [keys.bills],
    onDone: () => setToDelete(null),
  });

  const canSubmit =
    !!form.name && !!form.due_day_start && (form.cadence !== "annual" || !!form.month);

  return (
    <div className="flex flex-col gap-6 p-6">
      <h2 className="font-display text-huge font-bold">Bills</h2>

      {isLoading && (
        <div className="flex flex-col gap-3">
          {[0, 1].map((i) => (
            <Skeleton key={i} className="h-24 w-full rounded-2xl" />
          ))}
        </div>
      )}

      {!isLoading && list?.length === 0 && (
        <EmptyState
          icon={Receipt}
          title="No bills yet"
          hint="Add your recurring bills to track due dates."
        />
      )}

      {list && list.length > 0 && (
        <div className="flex flex-col gap-3">
          {list.map((b) => (
            <BillCard key={b.id} bill={b} isAdmin={isAdmin} onDelete={setToDelete} />
          ))}
        </div>
      )}

      {isAdmin && (
        <Card className="flex max-w-xl flex-col gap-3 p-5">
          <h3 className="font-display text-big font-bold">Add a bill</h3>
          <Input
            placeholder="Bill name"
            value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
            aria-label="Bill name"
          />
          <Input
            placeholder="Holder (optional)"
            value={form.holder}
            onChange={(e) => setForm({ ...form, holder: e.target.value })}
            aria-label="Holder"
          />
          <Select
            value={form.cadence}
            onValueChange={(v: "monthly" | "annual") =>
              setForm({ ...form, cadence: v, month: "" })
            }
          >
            <SelectTrigger aria-label="Cadence">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="monthly">Monthly</SelectItem>
              <SelectItem value="annual">Annual</SelectItem>
            </SelectContent>
          </Select>
          {form.cadence === "annual" && (
            <Select
              value={form.month}
              onValueChange={(v) => setForm({ ...form, month: v })}
            >
              <SelectTrigger aria-label="Month">
                <SelectValue placeholder="Select month" />
              </SelectTrigger>
              <SelectContent>
                {MONTH_NAMES.map((m, i) => (
                  <SelectItem key={i + 1} value={String(i + 1)}>
                    {m}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
          <Input
            type="number"
            placeholder="Due day start (1–31)"
            value={form.due_day_start}
            onChange={(e) => setForm({ ...form, due_day_start: e.target.value })}
            aria-label="Due day start"
            min={1}
            max={31}
          />
          <Input
            type="number"
            placeholder="Due day end (optional)"
            value={form.due_day_end}
            onChange={(e) => setForm({ ...form, due_day_end: e.target.value })}
            aria-label="Due day end"
            min={1}
            max={31}
          />
          <Button
            onClick={() => canSubmit && add.mutate(form)}
            disabled={add.isPending || !canSubmit}
          >
            <Plus /> Add bill
          </Button>
        </Card>
      )}

      <ConfirmDialog
        open={!!toDelete}
        title="Remove this bill?"
        body={toDelete?.name}
        confirmLabel="Remove"
        onConfirm={() => toDelete && remove.mutate(toDelete)}
        onCancel={() => setToDelete(null)}
      />
    </div>
  );
}
