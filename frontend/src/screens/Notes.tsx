import { useState } from "react";
import { NotebookPen, Trash2, Send } from "lucide-react";
import { api } from "../api/client";
import { useAuth } from "../lib/auth";
import { usePersonPicker } from "../lib/personPicker";
import { keys, useApiMutation, useNotes } from "@/api/hooks";
import type { Note } from "../api/types";
import { formatRelative } from "../lib/format";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Card } from "@/components/ui/card";
import { EmptyState } from "../components/EmptyState";
import { ErrorState, ListSkeleton } from "@/components/QueryState";
import { ConfirmDialog } from "../components/ConfirmDialog";

export function Notes() {
  const { user } = useAuth();
  const { selected, picker } = usePersonPicker();
  const { data: notes, isLoading, isError, refetch } = useNotes(selected);
  const [draft, setDraft] = useState("");
  const [toDelete, setToDelete] = useState<Note | null>(null);
  const add = useApiMutation((body: string) => api.post(`/api/people/${selected}/notes`, { body }),
    { success: "Note added", invalidate: [keys.notes(selected ?? 0)], onDone: () => setDraft("") });
  const remove = useApiMutation((n: Note) => api.delete(`/api/notes/${n.id}`),
    { success: "Note deleted", invalidate: [keys.notes(selected ?? 0)], onDone: () => setToDelete(null) });
  const canDelete = (n: Note) => user?.role === "admin" || user?.id === n.author_user_id;

  return (
    <div className="flex flex-col gap-6 p-6">
      <h2 className="font-display text-huge font-bold">Notes</h2>
      {picker}
      <Card className="flex max-w-2xl flex-col gap-3 p-5">
        <Textarea placeholder="Leave a note…" value={draft} onChange={(e) => setDraft(e.target.value)}
          aria-label="New note" rows={3} maxLength={2000} />
        <Button className="self-end" onClick={() => draft.trim() && add.mutate(draft)} disabled={add.isPending || !draft.trim()}>
          <Send /> Post note
        </Button>
      </Card>
      {isLoading && <ListSkeleton rows={2} />}
      {isError && <ErrorState onRetry={refetch} />}
      {!isLoading && !isError && (notes?.length ?? 0) === 0 && (
        <EmptyState icon={NotebookPen} title="No notes yet" hint="Notes you leave here are shared with the family." />
      )}
      <div className="flex flex-col gap-3">
        {notes?.map((n) => (
          <Card key={n.id} className="flex flex-col gap-2 p-4">
            <p className="whitespace-pre-wrap text-big">{n.body}</p>
            <div className="flex items-center justify-between gap-3 text-base text-muted-foreground">
              <span><span className="font-semibold">{n.author_name}</span> · {formatRelative(n.created_at)}</span>
              {canDelete(n) && (
                <Button variant="ghost" size="sm" onClick={() => setToDelete(n)} aria-label={`Delete note: ${n.body}`}>
                  <Trash2 />
                </Button>
              )}
            </div>
          </Card>
        ))}
      </div>
      <ConfirmDialog
        open={!!toDelete}
        title="Delete this note?"
        body={toDelete?.body}
        confirmLabel="Delete"
        onConfirm={() => toDelete && remove.mutate(toDelete)}
        onCancel={() => setToDelete(null)}
      />
    </div>
  );
}
