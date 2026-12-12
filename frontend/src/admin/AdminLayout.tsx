// admin/AdminLayout.tsx — dashboard shell with a collapsible left sidebar rail.
// Phones get a bottom bar (4 sections + More); from md the sidebar shows labels,
// and a toggle collapses it back to icons on wide screens.
import { lazy, Suspense, useState } from "react";
import {
  Home,
  CalendarDays,
  ListChecks,
  ShoppingCart,
  Cake,
  Pill,
  HeartPulse,
  Bandage,
  Users,
  Phone,
  NotebookPen,
  Receipt,
  Images,
  PanelLeftClose,
  PanelLeftOpen,
  Ellipsis,
} from "lucide-react";
import { AppErrorBoundary } from "../components/AppErrorBoundary";
import { MoreMenu, type NavItem } from "../components/MoreMenu";
import { Today } from "../screens/Today";
import { TodoScreen } from "../screens/TodoScreen";
import { GroceryScreen } from "../screens/GroceryScreen";
import { Schedule } from "../screens/Schedule";
import { Birthdays } from "../screens/Birthdays";
import { Medications } from "../screens/Medications";
import { BpLog } from "../screens/BpLog";
import { Contacts } from "../screens/Contacts";
import { Skeleton } from "@/components/ui/skeleton";
import { Notes } from "../screens/Notes";
import { Bills } from "../screens/Bills";
import { Wounds } from "../screens/Wounds";
import { useTabParam } from "@/lib/useTabParam";
import { cn } from "@/lib/utils";

// Admin-only heavies load on demand — parents' devices never pay for them.
const MonthView = lazy(() => import("./MonthView").then((m) => ({ default: m.MonthView })));
const Accounts = lazy(() => import("./Accounts").then((m) => ({ default: m.Accounts })));
const PhotosAdmin = lazy(() => import("./PhotosAdmin").then((m) => ({ default: m.PhotosAdmin })));

function LazyFallback() {
  return (
    <div className="flex flex-col gap-4 p-6">
      <Skeleton className="h-12 w-48" />
      <Skeleton className="h-64 w-full rounded-2xl" />
    </div>
  );
}

type Tab =
  | "today"
  | "schedule"
  | "todo"
  | "grocery"
  | "birthdays"
  | "meds"
  | "bp"
  | "wounds"
  | "accounts"
  | "contacts"
  | "notes"
  | "bills"
  | "photos"
  | "more";

const TABS: NavItem<Tab>[] = [
  { id: "today", label: "Today", icon: Home },
  { id: "schedule", label: "Schedule", icon: CalendarDays },
  { id: "todo", label: "To-do", icon: ListChecks },
  { id: "meds", label: "Medications", icon: Pill },
  { id: "bp", label: "Blood Pressure", icon: HeartPulse },
  { id: "wounds", label: "Wound Log", icon: Bandage },
  { id: "bills", label: "Bills", icon: Receipt },
  { id: "grocery", label: "Grocery", icon: ShoppingCart },
  { id: "birthdays", label: "Birthdays", icon: Cake },
  { id: "notes", label: "Notes", icon: NotebookPen },
  { id: "photos", label: "Photos", icon: Images },
  { id: "contacts", label: "Contacts", icon: Phone },
  { id: "accounts", label: "Accounts", icon: Users },
];

const PHONE_BAR: Tab[] = ["today", "schedule", "meds", "bp"];
const MORE = TABS.filter((t) => !PHONE_BAR.includes(t.id));
const TAB_IDS = [...TABS.map((t) => t.id), "more" as const];

export function AdminLayout() {
  const [tab, setTab] = useTabParam<Tab>(TAB_IDS, "today");
  const [collapsed, setCollapsed] = useState(false);

  return (
    <div className="flex h-full flex-col md:flex-row">
      <aside
        className={cn(
          "hidden h-full shrink-0 flex-col gap-1 overflow-y-auto border-r-2 border-border bg-card/60 p-2 transition-[width] md:flex",
          collapsed ? "w-16" : "w-56 lg:w-64",
        )}
      >
        <button
          onClick={() => setCollapsed((c) => !c)}
          aria-label={collapsed ? "Expand menu" : "Collapse menu"}
          aria-expanded={!collapsed}
          className="mb-1 flex items-center justify-center rounded-xl text-muted-foreground hover:bg-accent"
        >
          {collapsed ? <PanelLeftOpen className="h-6 w-6" /> : <PanelLeftClose className="h-6 w-6" />}
        </button>

        <nav aria-label="Sections" className="flex flex-col gap-1">
          {TABS.map(({ id, label, icon: Icon }) => {
            const active = tab === id;
            const showLabel = !collapsed;
            return (
              <button
                key={id}
                onClick={() => setTab(id)}
                aria-current={active ? "page" : undefined}
                title={collapsed ? label : undefined}
                className={cn(
                  "flex items-center gap-3 rounded-xl px-3 font-semibold transition-colors",
                  collapsed ? "justify-center" : "justify-start",
                  active
                    ? "bg-primary text-primary-foreground shadow-card"
                    : "text-foreground hover:bg-accent",
                )}
              >
                <Icon className="h-7 w-7 shrink-0" />
                <span className={cn("truncate text-base", showLabel ? "inline" : "hidden")}>
                  {label}
                </span>
              </button>
            );
          })}
        </nav>
      </aside>

      <main className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto w-full max-w-5xl">
          <AppErrorBoundary key={tab}>
          {tab === "today" && (
            <Today
              onOpenNotes={() => setTab("notes")}
              onNavigate={(t) => { if ((TAB_IDS as string[]).includes(t)) setTab(t as Tab); }}
            />
          )}
          {tab === "schedule" && (
            <>
              <Schedule canEdit />
              <Suspense fallback={<LazyFallback />}>
                <MonthView />
              </Suspense>
            </>
          )}
          {tab === "todo" && <TodoScreen />}
          {tab === "grocery" && <GroceryScreen />}
          {tab === "birthdays" && <Birthdays canEdit />}
          {tab === "meds" && <Medications />}
          {tab === "bp" && <BpLog />}
          {tab === "wounds" && <Wounds />}
          {tab === "accounts" && (
            <Suspense fallback={<LazyFallback />}>
              <Accounts />
            </Suspense>
          )}
          {tab === "photos" && (
            <Suspense fallback={<LazyFallback />}>
              <PhotosAdmin />
            </Suspense>
          )}
          {tab === "contacts" && <Contacts />}
          {tab === "notes" && <Notes />}
          {tab === "bills" && <Bills />}
          {tab === "more" && <MoreMenu items={MORE} onPick={setTab} />}
          </AppErrorBoundary>
        </div>
      </main>

      {/* Phones: bottom bar, icon + label, same place every visit. */}
      <nav aria-label="Sections" className="shrink-0 border-t-2 border-border bg-card/90 pb-[env(safe-area-inset-bottom)] backdrop-blur-md md:hidden">
        <ul className="flex">
          {[...TABS.filter((t) => PHONE_BAR.includes(t.id)), { id: "more" as const, label: "More", icon: Ellipsis }].map(
            ({ id, label, icon: Icon }) => {
              const active = tab === id || (id === "more" && MORE.some((m) => m.id === tab));
              return (
                <li key={id} className="min-w-0 flex-1">
                  <button
                    onClick={() => setTab(id)}
                    aria-current={active ? "page" : undefined}
                    className="flex w-full min-w-0 flex-col items-center justify-center gap-1 px-1 py-2"
                  >
                    <Icon className={cn("h-7 w-7", active ? "text-primary" : "text-muted-foreground")} />
                    <span className={cn("max-w-full truncate text-sm font-semibold", active ? "text-primary" : "text-muted-foreground")}>
                      {id === "meds" ? "Meds" : id === "bp" ? "BP" : label}
                    </span>
                  </button>
                </li>
              );
            },
          )}
        </ul>
      </nav>
    </div>
  );
}
