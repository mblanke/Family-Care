// Unified read-state wrapper: skeleton while loading, a directive retry card on
// failure, children once data lands. Replaces the old `data ?? []` pattern that
// silently rendered an empty (or forever-loading) screen when a request failed.
import type { ReactNode } from "react";
import { CloudOff, RotateCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";

type QueryLike<T> = {
  data: T | undefined;
  isLoading: boolean;
  isError: boolean;
  refetch: () => void;
};

export function QueryState<T>({
  query,
  skeleton,
  children,
}: {
  query: QueryLike<T>;
  skeleton?: ReactNode;
  children: (data: T) => ReactNode;
}) {
  if (query.isLoading) return <>{skeleton ?? <ListSkeleton />}</>;
  if (query.isError || query.data === undefined) return <ErrorState onRetry={query.refetch} />;
  return <>{children(query.data)}</>;
}

/** Shared default loading shape — three calm card-sized blocks. */
export function ListSkeleton({ rows = 3 }: { rows?: number }) {
  return (
    <div className="flex flex-col gap-3">
      {Array.from({ length: rows }, (_, i) => (
        <Skeleton key={i} className="h-20 w-full rounded-2xl" />
      ))}
    </div>
  );
}

export function ErrorState({ onRetry }: { onRetry: () => void }) {
  return (
    <div
      className="flex flex-col items-center gap-3 rounded-2xl border-2 border-dashed border-border p-10 text-center"
      role="alert"
    >
      <CloudOff className="h-12 w-12 text-muted-foreground" aria-hidden />
      <p className="text-big font-semibold">Couldn&rsquo;t load this</p>
      <p className="max-w-sm text-base text-muted-foreground">Check the connection, then try again.</p>
      <Button variant="outline" onClick={onRetry}>
        <RotateCw /> Try again
      </Button>
    </div>
  );
}
