import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Trash2, Plus, ListChecks } from "lucide-react";
import { api } from "../api/client";
import { keys, useApiMutation } from "@/api/hooks";
import type { Todo } from "../api/types";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { EmptyState } from "@/components/EmptyState";
import { ErrorState, ListSkeleton } from "@/components/QueryState";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { cn } from "@/lib/utils";

function Row({ t, onToggle, onDelete }: { t: Todo; onToggle: (t: Todo) => void; onDelete: (t: Todo) => void }) {
  return (
    <li>
      <Card className="flex items-center gap-4 p-4">
        {/* Whole row toggles — a generous tap target, not just the checkbox. */}
        <label className="flex flex-1 cursor-pointer items-center gap-4">
          <Checkbox
            checked={t.done}
            onCheckedChange={() => onToggle(t)}
            aria-label={t.done ? `Mark "${t.text}" not done` : `Mark "${t.text}" done`}
          />
          <span className={cn("text-big", t.done && "text-muted-foreground line-through")}>{t.text}</span>
        </label>
        <Button variant="ghost" size="icon" onClick={() => onDelete(t)} aria-label={`Delete "${t.text}"`}>
          <Trash2 />
        </Button>
      </Card>
    </li>
  );
}

export function TodoScreen() {
  const [text, setText] = useState("");
  const [toDelete, setToDelete] = useState<Todo | null>(null);
  const { data: items, isLoading, isError, refetch } = useQuery({
    queryKey: keys.todos,
    queryFn: () => api.get<Todo[]>("/api/todos"),
  });

  const add = useApiMutation((t: string) => api.post("/api/todos", { text: t }), {
    success: "Added to the list",
    invalidate: [keys.todos],
    onDone: () => setText(""),
  });
  // Optimistic: the row moves between Open/Done instantly; rollback on failure.
  const toggle = useApiMutation<Todo, Todo[]>((t) => api.post(`/api/todos/${t.id}/done`, { done: !t.done }), {
    invalidate: [keys.todos],
    optimistic: {
      key: keys.todos,
      update: (old, t) => old.map((x) => (x.id === t.id ? { ...x, done: !t.done } : x)),
    },
  });
  const remove = useApiMutation((t: Todo) => api.delete(`/api/todos/${t.id}`), {
    success: "Deleted",
    invalidate: [keys.todos],
    onDone: () => setToDelete(null),
  });

  function submit() {
    const v = text.trim();
    if (v) add.mutate(v);
  }

  const open = items?.filter((i) => !i.done) ?? [];
  const done = items?.filter((i) => i.done) ?? [];

  return (
    <div className="flex flex-col gap-6 p-6">
      <h2 className="font-display text-huge font-bold">To-do</h2>

      <div className="flex flex-col gap-1">
        <Label htmlFor="todo-new" className="text-base font-bold">New to-do item</Label>
        <div className="flex gap-touch">
          <Input
            id="todo-new"
            className="flex-1"
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && submit()}
          />
          <Button onClick={submit} disabled={add.isPending}>
            <Plus /> Add
          </Button>
        </div>
      </div>

      {isLoading ? (
        <ListSkeleton />
      ) : isError ? (
        <ErrorState onRetry={refetch} />
      ) : open.length === 0 && done.length === 0 ? (
        <EmptyState icon={ListChecks} title="Nothing on the list" hint="Add the first item above." />
      ) : (
        <>
          <ul className="flex flex-col gap-3">
            {open.map((t) => (
              <Row key={t.id} t={t} onToggle={toggle.mutate} onDelete={setToDelete} />
            ))}
            {open.length === 0 && <p className="text-base text-muted-foreground">All caught up. </p>}
          </ul>

          {done.length > 0 && (
            <section className="flex flex-col gap-3">
              <h3 className="font-display text-big font-bold">Done</h3>
              <ul className="flex flex-col gap-3 text-muted-foreground">
                {done.map((t) => (
                  <Row key={t.id} t={t} onToggle={toggle.mutate} onDelete={setToDelete} />
                ))}
              </ul>
            </section>
          )}
        </>
      )}

      <ConfirmDialog
        open={!!toDelete}
        title="Delete this item?"
        body={toDelete?.text}
        confirmLabel="Delete"
        onConfirm={() => toDelete && remove.mutate(toDelete)}
        onCancel={() => setToDelete(null)}
      />
    </div>
  );
}
