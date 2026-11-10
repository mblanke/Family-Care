import { useState } from "react";
import { usePeople } from "../api/hooks";
import { PersonBadge } from "../components/PersonBadge";
import { cn } from "@/lib/utils";

/** Person selector — color + name (PersonBadge), selected gets a brand ring. */
export function usePersonPicker() {
  const { data: people = [] } = usePeople();
  const [picked, setPicked] = useState<number | null>(null);
  const selected = picked ?? people[0]?.id ?? null;

  const picker = (
    <div className="flex flex-wrap gap-touch" role="group" aria-label="Choose a person">
      {people.map((p) => (
        <button
          key={p.id}
          onClick={() => setPicked(p.id)}
          aria-pressed={selected === p.id}
          className={cn(
            "rounded-2xl p-1 transition",
            selected === p.id ? "ring-2 ring-primary ring-offset-2" : "opacity-60 hover:opacity-100",
          )}
        >
          <PersonBadge person={p} />
        </button>
      ))}
    </div>
  );

  return { people, selected, picker };
}
