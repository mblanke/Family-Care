// Shared TanStack Query layer. Centralizes query keys + fetchers so screens get
// caching, loading, and error state for free, and mutations invalidate cleanly.
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "./client";
import { notify } from "../lib/toast";
import type { Person } from "../lib/people";
import type { TodayData, Note, CareFeed } from "./types";

export const keys = {
  people: ["people"] as const,
  today: ["today"] as const,
  todos: ["todos"] as const,
  grocery: (store: string) => ["grocery", store] as const,
  contacts: ["contacts"] as const,
  week: ["week"] as const,
  birthdays: ["birthdays"] as const,
  accounts: ["accounts"] as const,
  medications: (personId: number) => ["medications", personId] as const,
  bp: (personId: number, days: number) => ["bp", personId, days] as const,
  notes: (pid: number) => ["notes", pid] as const,
  bills: ["bills"] as const,
  medPickups: ["medPickups"] as const,
  careFeed: ["careFeed"] as const,
  medAdmin: (personId: number) => ["medAdmin", personId] as const,
};

export function usePeople() {
  return useQuery({ queryKey: keys.people, queryFn: () => api.get<Person[]>("/api/people") });
}

export function useToday() {
  return useQuery({ queryKey: keys.today, queryFn: () => api.get<TodayData>("/api/today") });
}

/** The proactive "needs attention" feed. Refetches periodically so a slot crossing its
 *  ready hour (or a pill getting checked off) shows up without a manual reload. */
export function useCareFeed() {
  return useQuery({
    queryKey: keys.careFeed,
    queryFn: () => api.get<CareFeed>("/api/care/feed"),
    refetchInterval: 5 * 60 * 1000,
  });
}

/** Map of person id → person, for tinting cards with the right identity color. */
export function usePeopleMap() {
  const q = usePeople();
  const list = Array.isArray(q.data) ? q.data : [];
  const map = new Map(list.map((p) => [p.id, p]));
  return { ...q, map };
}

export function useNotes(personId: number | null) {
  return useQuery({ queryKey: keys.notes(personId ?? 0), enabled: personId != null,
    queryFn: () => api.get<Note[]>(`/api/people/${personId}/notes`) });
}

/**
 * Wrap a mutation with unified feedback: optional success toast, query
 * invalidation, and a directive error toast. Omit `success` for silent
 * mutations (toggles, steppers) that shouldn't toast on every tap.
 */
export function useApiMutation<TArgs = void>(
  fn: (args: TArgs) => Promise<unknown>,
  opts?: {
    success?: string | ((args: TArgs) => string);
    invalidate?: readonly (readonly unknown[])[];
    onDone?: () => void;
  },
) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: (_data, args) => {
      if (opts?.success) {
        notify.success(typeof opts.success === "function" ? opts.success(args) : opts.success);
      }
      opts?.invalidate?.forEach((k) => qc.invalidateQueries({ queryKey: k as unknown[] }));
      opts?.onDone?.();
    },
    onError: (err) => notify.error(err),
  });
}
