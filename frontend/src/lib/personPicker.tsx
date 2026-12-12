import { useState } from "react";
import { Check } from "lucide-react";
import { usePeople } from "../api/hooks";
import { useAuth } from "./auth";
import { PersonBadge } from "../components/PersonBadge";
import { cn } from "@/lib/utils";

// The pick survives tab switches (each screen mounts its own picker) but not a new
// session. Keyed by user so a shared tablet never carries one person's pick to the next.
const storageKey = (userId: number | undefined) => `fh.person.${userId ?? "anon"}`;

function readStored(userId: number | undefined): number | null {
  try {
    const v = sessionStorage.getItem(storageKey(userId));
    return v == null ? null : Number(v);
  } catch {
    return null;
  }
}

/** Person selector — color + name (PersonBadge). A parent starts on their own record, shown as "You". */
export function usePersonPicker() {
  const { data } = usePeople();
  const people = Array.isArray(data) ? data : [];
  const { user } = useAuth();
  const ownId = user?.person_id ?? null;
  const [picked, setPickedState] = useState<number | null>(() => readStored(user?.id));
  const valid = (id: number | null) => id != null && people.some((p) => p.id === id);
  const fallback = user?.role === "parent" && valid(ownId) ? ownId : people[0]?.id ?? null;
  const selected = valid(picked) ? picked : fallback;

  function setPicked(id: number) {
    setPickedState(id);
    try {
      sessionStorage.setItem(storageKey(user?.id), String(id));
    } catch {
      /* private mode: the pick just won't persist across tabs */
    }
  }

  const picker = (
    <div className="flex flex-wrap gap-touch" role="group" aria-label="Choose a person">
      {people.map((p) => {
        const on = selected === p.id;
        return (
          <button
            key={p.id}
            onClick={() => setPicked(p.id)}
            aria-pressed={on}
            className={cn(
              "flex items-center gap-1 rounded-2xl border-2 p-1 pr-3 transition-colors",
              on ? "border-primary bg-primary/10" : "border-transparent bg-card hover:bg-accent",
            )}
          >
            <PersonBadge person={p.id === ownId ? { ...p, name: "You" } : p} />
            <Check aria-hidden className={cn("h-6 w-6 text-primary", !on && "invisible")} />
          </button>
        );
      })}
    </div>
  );

  return { people, selected, picker };
}
