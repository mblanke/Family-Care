// Manage the family photos that rotate on the parents' Today screen.
import { useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Images, Loader2, Trash2, Upload } from "lucide-react";
import { api } from "../api/client";
import type { FamilyPhoto } from "../api/types";
import { notify } from "@/lib/toast";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/EmptyState";
import { ErrorState, ListSkeleton } from "@/components/QueryState";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { useApiMutation } from "@/api/hooks";

export function PhotosAdmin() {
  const qc = useQueryClient();
  const fileRef = useRef<HTMLInputElement>(null);
  const [caption, setCaption] = useState("");
  const [busy, setBusy] = useState(false);
  const [toDelete, setToDelete] = useState<FamilyPhoto | null>(null);

  const { data: photos, isLoading, isError, refetch } = useQuery({
    queryKey: ["photos"],
    queryFn: () => api.get<FamilyPhoto[]>("/api/photos"),
  });

  const remove = useApiMutation((p: FamilyPhoto) => api.delete(`/api/photos/${p.id}`), {
    success: "Photo deleted",
    invalidate: [["photos"]],
    onDone: () => setToDelete(null),
  });

  async function upload() {
    const file = fileRef.current?.files?.[0];
    if (!file) return;
    setBusy(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      if (caption.trim()) fd.append("caption", caption.trim());
      const res = await fetch("/api/photos", { method: "POST", credentials: "include", body: fd });
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).detail ?? "Upload failed");
      notify.success("Photo added to the rotation");
      setCaption("");
      if (fileRef.current) fileRef.current.value = "";
      qc.invalidateQueries({ queryKey: ["photos"] });
    } catch (e) {
      notify.error(e);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-6 p-6">
      <h2 className="font-display text-huge font-bold">Family photos</h2>
      <p className="text-base text-muted-foreground">
        These rotate on the Today screen — one photo per day, tap for the next.
      </p>

      <Card className="flex max-w-xl flex-col gap-3 p-5">
        <h3 className="font-display text-big font-bold">Add a photo</h3>
        <Input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" aria-label="Choose a photo" />
        <Input
          placeholder="Caption (optional, read aloud with the photo)"
          value={caption}
          onChange={(e) => setCaption(e.target.value)}
          aria-label="Caption"
        />
        <Button onClick={upload} disabled={busy}>
          {busy ? <Loader2 className="h-5 w-5 animate-spin" /> : <Upload />} Add photo
        </Button>
      </Card>

      {isLoading ? (
        <ListSkeleton />
      ) : isError ? (
        <ErrorState onRetry={refetch} />
      ) : (photos?.length ?? 0) === 0 ? (
        <EmptyState icon={Images} title="No photos yet" hint="Add the first one above — grandkids recommended." />
      ) : (
        <div className="grid grid-cols-2 gap-4 md:grid-cols-3">
          {photos!.map((p) => (
            <Card key={p.id} className="overflow-hidden p-0">
              <img src={`/api/photos/${p.id}/file`} alt={p.caption ?? "Family photo"} className="h-40 w-full object-cover" />
              <div className="flex items-center justify-between gap-2 p-3">
                <span className="truncate text-base">{p.caption ?? "—"}</span>
                <Button variant="ghost" size="icon" onClick={() => setToDelete(p)} aria-label="Delete photo">
                  <Trash2 />
                </Button>
              </div>
            </Card>
          ))}
        </div>
      )}

      <ConfirmDialog
        open={!!toDelete}
        title="Delete this photo?"
        body={toDelete?.caption}
        confirmLabel="Delete"
        onConfirm={() => toDelete && remove.mutate(toDelete)}
        onCancel={() => setToDelete(null)}
      />
    </div>
  );
}
