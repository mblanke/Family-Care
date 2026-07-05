import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Receipt, Trash2, Plus } from "lucide-react";
import { api } from "../api/client";
import { useAuth } from "../lib/auth";
import { keys, useApiMutation } from "@/api/hooks";
import { billSchema, type BillForm } from "@/lib/schemas";
import { Form, FormControl, FormField, FormItem, FormMessage } from "@/components/ui/form";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { EmptyState } from "../components/EmptyState";
import { ErrorState } from "@/components/QueryState";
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

// Format an ISO date (YYYY-MM-DD) as "Jul 20" without timezone drift.
function shortDate(iso: string): string {
  const [, m, d] = iso.split("-").map(Number);
  return `${MONTH_NAMES[m - 1].slice(0, 3)} ${d}`;
}

const EMPTY_FORM: BillForm = {
  name: "",
  holder: "",
  cadence: "monthly",
  month: "",
  due_day_start: "",
  due_day_end: "",
};

function BillCard({
  bill,
  isAdmin,
  onDelete,
  onTogglePaid,
}: {
  bill: Bill;
  isAdmin: boolean;
  onDelete: (b: Bill) => void;
  onTogglePaid: (b: Bill, paid: boolean) => void;
}) {
  return (
    <Card className={cn("flex flex-col gap-2 p-4", bill.paid && "bg-confirm/5")}>
      <div className="flex items-center gap-3">
        {isAdmin && (
          <Checkbox
            checked={bill.paid}
            onCheckedChange={(v) => onTogglePaid(bill, v === true)}
            aria-label={`Mark ${bill.name} paid`}
          />
        )}
        <span className="flex-1 text-big font-bold">{bill.name}</span>
        {bill.paid && (
          <Badge className="border-confirm/40 bg-confirm/15 text-confirm">Paid</Badge>
        )}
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
        {bill.paid && (
          <span className="text-muted-foreground">
            {" "}· paid until {shortDate(bill.next_due)}
          </span>
        )}
      </p>
    </Card>
  );
}

export function Bills() {
  const { user } = useAuth();
  const isAdmin = user?.role === "admin";
  const [toDelete, setToDelete] = useState<Bill | null>(null);
  const form = useForm<BillForm>({ resolver: zodResolver(billSchema), defaultValues: EMPTY_FORM });
  const cadence = form.watch("cadence");

  const { data: list, isLoading, isError, refetch } = useQuery({
    queryKey: keys.bills,
    queryFn: () => api.get<Bill[]>("/api/bills"),
  });

  const add = useApiMutation(
    (f: BillForm) =>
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
      onDone: () => form.reset(EMPTY_FORM),
    },
  );

  const remove = useApiMutation((b: Bill) => api.delete(`/api/bills/${b.id}`), {
    success: "Bill removed",
    invalidate: [keys.bills],
    onDone: () => setToDelete(null),
  });

  // Optimistic: the paid check flips instantly; the server recomputes next_due on settle.
  const markPaid = useApiMutation<{ bill: Bill; paid: boolean }, Bill[]>(
    ({ bill, paid }) => api.post(`/api/bills/${bill.id}/paid`, { paid }),
    {
      success: ({ paid }) => (paid ? "Marked paid" : "Marked unpaid"),
      invalidate: [keys.bills, keys.today],
      optimistic: {
        key: keys.bills,
        update: (old, { bill, paid }) => old.map((b) => (b.id === bill.id ? { ...b, paid } : b)),
      },
    },
  );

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

      {isError && <ErrorState onRetry={refetch} />}

      {!isLoading && !isError && list?.length === 0 && (
        <EmptyState
          icon={Receipt}
          title="No bills yet"
          hint="Add your recurring bills to track due dates."
        />
      )}

      {list && list.length > 0 && (
        <div className="flex flex-col gap-3">
          {list.map((b) => (
            <BillCard
              key={b.id}
              bill={b}
              isAdmin={isAdmin}
              onDelete={setToDelete}
              onTogglePaid={(bill, paid) => markPaid.mutate({ bill, paid })}
            />
          ))}
        </div>
      )}

      {isAdmin && (
        <Card className="flex max-w-xl flex-col gap-3 p-5">
          <h3 className="font-display text-big font-bold">Add a bill</h3>
          <Form {...form}>
            <form className="flex flex-col gap-3" onSubmit={form.handleSubmit((f) => add.mutate(f))}>
              <FormField
                control={form.control}
                name="name"
                render={({ field }) => (
                  <FormItem>
                    <FormControl>
                      <Input placeholder="Bill name" aria-label="Bill name" {...field} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="holder"
                render={({ field }) => (
                  <FormItem>
                    <FormControl>
                      <Input placeholder="Holder (optional)" aria-label="Holder" {...field} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="cadence"
                render={({ field }) => (
                  <FormItem>
                    <Select
                      value={field.value}
                      onValueChange={(v) => {
                        field.onChange(v);
                        form.setValue("month", "");
                      }}
                    >
                      <FormControl>
                        <SelectTrigger aria-label="Cadence">
                          <SelectValue />
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent>
                        <SelectItem value="monthly">Monthly</SelectItem>
                        <SelectItem value="annual">Annual</SelectItem>
                      </SelectContent>
                    </Select>
                  </FormItem>
                )}
              />
              {cadence === "annual" && (
                <FormField
                  control={form.control}
                  name="month"
                  render={({ field }) => (
                    <FormItem>
                      <Select value={field.value} onValueChange={field.onChange}>
                        <FormControl>
                          <SelectTrigger aria-label="Month">
                            <SelectValue placeholder="Select month" />
                          </SelectTrigger>
                        </FormControl>
                        <SelectContent>
                          {MONTH_NAMES.map((m, i) => (
                            <SelectItem key={i + 1} value={String(i + 1)}>
                              {m}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              )}
              <FormField
                control={form.control}
                name="due_day_start"
                render={({ field }) => (
                  <FormItem>
                    <FormControl>
                      <Input
                        type="number"
                        placeholder="Due day start (1–31)"
                        aria-label="Due day start"
                        min={1}
                        max={31}
                        {...field}
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="due_day_end"
                render={({ field }) => (
                  <FormItem>
                    <FormControl>
                      <Input
                        type="number"
                        placeholder="Due day end (optional)"
                        aria-label="Due day end"
                        min={1}
                        max={31}
                        {...field}
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <Button type="submit" disabled={add.isPending}>
                <Plus /> Add bill
              </Button>
            </form>
          </Form>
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
