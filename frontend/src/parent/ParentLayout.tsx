// parent/ParentLayout.tsx — today-first, fixed bottom tab bar, icon + label.
// The bar lives in the layout flow (not position:fixed) so it can never overlap
// content, and stays in the exact same place every visit — key for relearning.
import { motion } from "framer-motion";
import { Home, ListChecks, ShoppingCart, Pill, HeartPulse, Bandage, Phone, NotebookPen, type LucideIcon } from "lucide-react";
import { Today } from "../screens/Today";
import { TodoScreen } from "../screens/TodoScreen";
import { GroceryScreen } from "../screens/GroceryScreen";
import { Medications } from "../screens/Medications";
import { BpLog } from "../screens/BpLog";
import { Contacts } from "../screens/Contacts";
import { Notes } from "../screens/Notes";
import { Wounds } from "../screens/Wounds";
import { usePrefersReducedMotion } from "@/lib/motion";
import { useTabParam } from "@/lib/useTabParam";
import { useIdleReturn } from "@/lib/useIdleReturn";
import { cn } from "@/lib/utils";

type Tab = "today" | "todo" | "grocery" | "meds" | "bp" | "wounds" | "contacts" | "notes";
const TABS: { id: Tab; label: string; icon: LucideIcon }[] = [
  { id: "today", label: "Today", icon: Home },
  { id: "todo", label: "To-do", icon: ListChecks },
  { id: "grocery", label: "Grocery", icon: ShoppingCart },
  { id: "meds", label: "Meds", icon: Pill },
  { id: "bp", label: "BP", icon: HeartPulse },
  { id: "wounds", label: "Wound", icon: Bandage },
  { id: "contacts", label: "Contacts", icon: Phone },
  { id: "notes", label: "Notes", icon: NotebookPen },
];

const TAB_IDS = TABS.map((t) => t.id);

export function ParentLayout() {
  const [tab, setTab] = useTabParam<Tab>(TAB_IDS, "today");
  const reduced = usePrefersReducedMotion();
  // Kiosk behaviour: an untouched board drifts home so it's never "stuck" in a submenu.
  useIdleReturn(() => setTab("today"), 5);

  return (
    <div className="flex h-full flex-col">
      <main className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto w-full max-w-3xl">
          {tab === "today" && (
            <Today
              onOpenNotes={() => setTab("notes")}
              onNavigate={(t) => { if (TABS.some((x) => x.id === t)) setTab(t as Tab); }}
            />
          )}
          {tab === "todo" && <TodoScreen />}
          {tab === "grocery" && <GroceryScreen />}
          {tab === "meds" && <Medications />}
          {tab === "bp" && <BpLog />}
          {tab === "wounds" && <Wounds />}
          {tab === "contacts" && <Contacts />}
          {tab === "notes" && <Notes />}
        </div>
      </main>

      <nav
        aria-label="Sections"
        className="shrink-0 border-t-2 border-border bg-card/90 pb-[env(safe-area-inset-bottom)] backdrop-blur-md"
      >
        <ul className="mx-auto flex max-w-3xl">
          {TABS.map(({ id, label, icon: Icon }) => {
            const active = tab === id;
            return (
              <li key={id} className="flex-1">
                <button
                  onClick={() => setTab(id)}
                  aria-current={active ? "page" : undefined}
                  className="relative flex w-full flex-col items-center justify-center gap-1 px-1 py-2"
                >
                  {active && (
                    <motion.span
                      layoutId="parentTabIndicator"
                      className="absolute inset-x-2 top-0 h-1 rounded-full bg-primary"
                      transition={reduced ? { duration: 0 } : { type: "spring", stiffness: 500, damping: 40 }}
                    />
                  )}
                  <Icon className={cn("h-7 w-7", active ? "text-primary" : "text-muted-foreground")} />
                  <span
                    className={cn(
                      "text-sm font-semibold",
                      active ? "text-primary" : "text-muted-foreground",
                    )}
                  >
                    {label}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      </nav>
    </div>
  );
}
