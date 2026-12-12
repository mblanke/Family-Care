import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Plus, Minus, ShoppingCart } from "lucide-react";
import { api } from "../api/client";
import { keys, useApiMutation } from "@/api/hooks";
import type { GroceryItem } from "../api/types";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { EmptyState } from "@/components/EmptyState";
import { ErrorState, ListSkeleton } from "@/components/QueryState";
import { ConfirmDialog } from "../components/ConfirmDialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { cn } from "@/lib/utils";

type Filter = "costco" | "grocery" | "all";
const STORE_LABEL: Record<string, string> = { costco: "Costco", grocery: "Grocery", either: "Either" };
const FILTERS: { id: Filter; label: string }[] = [
  { id: "costco", label: "Costco" },
  { id: "grocery", label: "Grocery" },
  { id: "all", label: "All" },
];

export function GroceryScreen() {
  const [filter, setFilter] = useState<Filter>("all");
  const [name, setName] = useState("");
  const [store, setStore] = useState<"costco" | "grocery" | "either">("either");
  const [confirmClear, setConfirmClear] = useState(false);

  const { data: items, isLoading, isError, refetch } = useQuery({
    queryKey: keys.grocery(filter),
    queryFn: () => api.get<GroceryItem[]>(`/api/grocery?store=${filter}`),
  });

  const invalidateAll = [["grocery"]];
  const add = useApiMutation(
    (p: { name: string; store: string }) => api.post("/api/grocery", p),
    { success: "Added", invalidate: invalidateAll, onDone: () => setName("") },
  );
  // Optimistic: check-off and the +/- stepper respond on tap, not on server round-trip.
  const check = useApiMutation<GroceryItem, GroceryItem[]>(
    (i) => api.post(`/api/grocery/${i.id}/check`, { checked: !i.checked }),
    {
      invalidate: invalidateAll,
      optimistic: {
        key: keys.grocery(filter),
        update: (old, i) => old.map((x) => (x.id === i.id ? { ...x, checked: !i.checked } : x)),
      },
    },
  );
  const step = useApiMutation<{ i: GroceryItem; d: number }, GroceryItem[]>(
    (p) => api.post(`/api/grocery/${p.i.id}/qty`, { qty: p.i.qty + p.d }),
    {
      invalidate: invalidateAll,
      optimistic: {
        key: keys.grocery(filter),
        update: (old, p) => old.map((x) => (x.id === p.i.id ? { ...x, qty: Math.max(1, x.qty + p.d) } : x)),
      },
    },
  );
  const clear = useApiMutation(() => api.post("/api/grocery/clear-checked"), {
    success: "Cleared checked items",
    invalidate: invalidateAll,
    onDone: () => setConfirmClear(false),
  });

  function submit() {
    const v = name.trim();
    if (v) add.mutate({ name: v, store });
  }

  const list = items ?? [];
  const groups =
    filter === "all"
      ? (["costco", "grocery", "either"] as const).map(
          (s) => [STORE_LABEL[s], list.filter((i) => i.store === s)] as const,
        )
      : [[STORE_LABEL[filter], list] as const];
  const isEmpty = !isLoading && !isError && list.length === 0;

  return (
    <div className="flex flex-col gap-6 p-6">
      <h2 className="font-display text-huge font-bold">Grocery</h2>

      {/* Segmented control — labels, not color-only */}
      <div className="inline-flex gap-1 rounded-2xl bg-muted p-1" role="group" aria-label="Filter by store">
        {FILTERS.map((f) => {
          const active = filter === f.id;
          return (
            <button
              key={f.id}
              onClick={() => setFilter(f.id)}
              aria-pressed={active}
              className={cn(
                "flex-1 rounded-xl px-4 text-big font-bold transition-colors",
                active ? "bg-card text-primary shadow-card" : "text-muted-foreground",
              )}
            >
              {f.label}
            </button>
          );
        })}
      </div>

      {/* Add item row */}
      <div className="flex flex-wrap gap-touch">
        <Input
          className="min-w-[12rem] flex-1"
          placeholder="Add an item"
          value={name}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && submit()}
          aria-label="New grocery item"
        />
        <Select value={store} onValueChange={(v) => setStore(v as typeof store)}>
          <SelectTrigger className="w-40" aria-label="Store">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="either">Either</SelectItem>
            <SelectItem value="costco">Costco</SelectItem>
            <SelectItem value="grocery">Grocery</SelectItem>
          </SelectContent>
        </Select>
        <Button onClick={submit} disabled={add.isPending}>
          <Plus /> Add
        </Button>
      </div>

      {isLoading ? (
        <ListSkeleton />
      ) : isError ? (
        <ErrorState onRetry={refetch} />
      ) : isEmpty ? (
        <EmptyState icon={ShoppingCart} title="The list is empty" hint="Add the first item above." />
      ) : (
        groups.map(([label, glist]) =>
          glist.length === 0 ? null : (
            <section key={label} className="flex flex-col gap-3">
              <h3 className="font-display text-big font-bold">{label}</h3>
              <ul className="flex flex-col gap-3">
                {[...glist]
                  .sort((a, b) => Number(a.checked) - Number(b.checked))
                  .map((i) => (
                    <li key={i.id}>
                      <Card className={cn("flex flex-wrap items-center gap-4 p-4", i.checked && "text-muted-foreground")}>
                        <label className="flex min-w-[8rem] flex-1 cursor-pointer items-center gap-4">
                          <Checkbox
                            checked={i.checked}
                            onCheckedChange={() => check.mutate(i)}
                            aria-label={i.checked ? `Uncheck ${i.name}` : `Check ${i.name}`}
                          />
                          <span className={cn("text-big", i.checked && "line-through")}>{i.name}</span>
                        </label>
                        <div className="ml-auto flex items-center gap-2">
                          <Button
                            variant="outline"
                            size="icon"
                            onClick={() => step.mutate({ i, d: -1 })}
                            disabled={i.qty <= 1}
                            aria-label={`Less ${i.name}`}
                          >
                            <Minus />
                          </Button>
                          <span className="w-10 text-center text-big tabular-nums" aria-live="polite">
                            {i.qty}
                          </span>
                          <Button
                            variant="outline"
                            size="icon"
                            onClick={() => step.mutate({ i, d: 1 })}
                            aria-label={`More ${i.name}`}
                          >
                            <Plus />
                          </Button>
                        </div>
                      </Card>
                    </li>
                  ))}
              </ul>
            </section>
          ),
        )
      )}

      {list.some((i) => i.checked) && (
        <Button variant="outline" onClick={() => setConfirmClear(true)}>
          Clear checked
        </Button>
      )}

      <ConfirmDialog
        open={confirmClear}
        title="Clear all checked items?"
        confirmLabel="Clear"
        onConfirm={() => clear.mutate()}
        onCancel={() => setConfirmClear(false)}
      />
    </div>
  );
}
