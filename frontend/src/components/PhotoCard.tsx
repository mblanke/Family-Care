// A rotating family photo on Today — no care function, pure joy. The photo of
// the day is index-stable (same photo all day); tapping shows the next one.
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { api } from "../api/client";
import type { FamilyPhoto } from "../api/types";
import { Card } from "@/components/ui/card";

function dayOfYear(d: Date): number {
  return Math.floor((d.getTime() - new Date(d.getFullYear(), 0, 0).getTime()) / 86_400_000);
}

export function PhotoCard() {
  const { data } = useQuery({
    queryKey: ["photos"],
    queryFn: () => api.get<FamilyPhoto[]>("/api/photos"),
    staleTime: 60 * 60 * 1000,
  });
  const [offset, setOffset] = useState(0);

  const photos = data ?? [];
  if (photos.length === 0) return null;
  const photo = photos[(dayOfYear(new Date()) + offset) % photos.length];

  return (
    <Card className="overflow-hidden p-0">
      <button
        className="block w-full text-left"
        onClick={() => setOffset((o) => o + 1)}
        aria-label={photos.length > 1 ? "Show the next family photo" : "Family photo"}
      >
        <img
          src={`/api/photos/${photo.id}/file`}
          alt={photo.caption ?? "Family photo"}
          className="max-h-96 w-full object-cover"
        />
        {photo.caption && <p className="px-5 py-3 text-base font-semibold">{photo.caption}</p>}
      </button>
    </Card>
  );
}
