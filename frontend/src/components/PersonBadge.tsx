// Person identity = color + name, always together (never color alone).
// Built on the themed Badge; the person's color tints the border + dot.
import { type Person } from "../lib/people";
import { Badge } from "@/components/ui/badge";

export function PersonBadge({ person }: { person: Person }) {
  return (
    <Badge
      variant="outline"
      style={{ borderColor: person.color, color: "hsl(var(--foreground))" }}
    >
      <span aria-hidden className="h-4 w-4 rounded-full" style={{ background: person.color }} />
      {person.name}
    </Badge>
  );
}
