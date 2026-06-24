// Shared TanStack Query hooks. Centralizes query keys + fetchers so screens get
// caching, loading, and error state for free, and mutations can invalidate cleanly.
import { useQuery } from "@tanstack/react-query";
import { api } from "./client";
import type { Person } from "../lib/people";
import type { TodayData } from "./types";

export const keys = {
  people: ["people"] as const,
  today: ["today"] as const,
};

export function usePeople() {
  return useQuery({ queryKey: keys.people, queryFn: () => api.get<Person[]>("/api/people") });
}

export function useToday() {
  return useQuery({ queryKey: keys.today, queryFn: () => api.get<TodayData>("/api/today") });
}

/** Map of person id → person, for tinting cards with the right identity color. */
export function usePeopleMap() {
  const q = usePeople();
  const map = new Map((q.data ?? []).map((p) => [p.id, p]));
  return { ...q, map };
}
