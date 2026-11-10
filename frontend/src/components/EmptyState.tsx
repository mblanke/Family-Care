import { type LucideIcon } from "lucide-react";

/** A calm, directive empty state — an invitation to act, never a dead end. */
export function EmptyState({
  icon: Icon,
  title,
  hint,
}: {
  icon: LucideIcon;
  title: string;
  hint?: string;
}) {
  return (
    <div className="flex flex-col items-center gap-3 rounded-2xl border-2 border-dashed border-border p-10 text-center">
      <Icon className="h-12 w-12 text-muted-foreground" aria-hidden />
      <p className="text-big font-semibold">{title}</p>
      {hint && <p className="max-w-sm text-base text-muted-foreground">{hint}</p>}
    </div>
  );
}
