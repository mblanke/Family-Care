// The "More" tab: the sections that don't fit a 5-slot phone tab bar, as big rows.
import { ChevronRight, type LucideIcon } from "lucide-react";
import { Card } from "@/components/ui/card";

export interface NavItem<T extends string> { id: T; label: string; icon: LucideIcon }

export function MoreMenu<T extends string>({ items, onPick }: { items: NavItem<T>[]; onPick: (id: T) => void }) {
  return (
    <div className="flex flex-col gap-6 p-6">
      <h2 className="font-display text-huge font-bold">More</h2>
      <Card className="flex flex-col p-2">
        {items.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            onClick={() => onPick(id)}
            className="flex items-center gap-4 rounded-2xl px-4 py-3 text-left text-big font-semibold hover:bg-accent"
          >
            <Icon className="h-7 w-7 shrink-0 text-primary" aria-hidden />
            <span className="flex-1">{label}</span>
            <ChevronRight className="h-6 w-6 text-muted-foreground" aria-hidden />
          </button>
        ))}
      </Card>
    </div>
  );
}
