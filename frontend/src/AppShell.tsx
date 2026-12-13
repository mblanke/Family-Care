// AppShell — fixed bright header + a full-height region the role layout fills.
// Using internal scroll regions (not page scroll) gives a stable 2026 app shell:
// the header never moves, and parent/admin own their own nav + scrolling.
import { useState, useSyncExternalStore } from "react";
import { useAuth } from "./lib/auth";
import { useFontScale, type FontScale } from "./lib/fontScale";
import { TAB_EVENT } from "./lib/useTabParam";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger } from "@/components/ui/select";
import { ConfirmDialog } from "./components/ConfirmDialog";
import { ParentLayout } from "./parent/ParentLayout";
import { AdminLayout } from "./admin/AdminLayout";
import { AppErrorBoundary } from "./components/AppErrorBoundary";
import { OfflineBanner } from "./components/OfflineBanner";
import { ALargeSmall, LogOut } from "lucide-react";

// shortcut: duplicates the layouts' tab labels (kept short for the header); hoist one
// shared nav list if the sections change often.
const SECTION: Record<string, string> = {
  today: "Today", schedule: "Schedule", todo: "To-do", grocery: "Grocery", birthdays: "Birthdays",
  meds: "Meds", bp: "Blood pressure", wounds: "Wound log", accounts: "Accounts", contacts: "Contacts",
  notes: "Notes", bills: "Bills", photos: "Photos", more: "More",
};

function subscribeTab(cb: () => void) {
  window.addEventListener("popstate", cb);
  window.addEventListener(TAB_EVENT, cb);
  return () => {
    window.removeEventListener("popstate", cb);
    window.removeEventListener(TAB_EVENT, cb);
  };
}
const readTab = () => new URLSearchParams(window.location.search).get("tab") ?? "today";

export function AppShell() {
  const { user, displayName, logout } = useAuth();
  const { scale, setScale, options, label } = useFontScale();
  const isParent = user?.role === "parent";
  const [confirmOut, setConfirmOut] = useState(false);
  const tab = useSyncExternalStore(subscribeTab, readTab);
  const section = Object.hasOwn(SECTION, tab) ? SECTION[tab] : "Today";   // ?tab=__proto__ must not crash
  const shortName = displayName.replace(/^The\s+/i, "");

  return (
    <div className="flex h-[100dvh] flex-col bg-background text-foreground">
      <header className="z-30 flex shrink-0 flex-wrap items-center justify-between gap-3 border-b-2 border-border bg-card/85 px-4 py-3 pt-[max(0.75rem,env(safe-area-inset-top))] backdrop-blur-md">
        {/* Two short lines instead of one long truncated one on a phone. */}
        <h1 className="flex min-w-[5rem] flex-1 flex-col leading-tight">
          <span className="truncate text-sm font-semibold text-muted-foreground">{shortName}</span>
          <span className="font-display text-[1.125rem] font-bold sm:text-big">{section}</span>
        </h1>
        {/* At Large text on a phone the controls drop to their own row instead of pushing sideways. */}
        <div className="ml-auto flex min-w-0 items-center gap-touch">
          <Select value={scale} onValueChange={(v) => void setScale(v as FontScale)}>
            <SelectTrigger className="w-auto shrink-0 gap-2 rounded-pill px-3" aria-label={`Text size: ${label}`}>
              <ALargeSmall className="h-6 w-6 shrink-0" aria-hidden />
              {/* Phones: the Aa icon carries "Text"; the trigger's label says it in full. */}
              <span><span className={isParent ? "" : "hidden min-[430px]:inline"}>Text: </span>{label}</span>
            </SelectTrigger>
            <SelectContent>
              {options.map(([id, name]) => (
                <SelectItem key={id} value={id}>{name}</SelectItem>
              ))}
            </SelectContent>
          </Select>
          {/* Parents never see Sign out: getting back in needs a password they may not have. */}
          {!isParent && (
            <Button variant="outline" size="sm" onClick={() => setConfirmOut(true)} aria-label="Sign out">
              <LogOut />
              <span className="hidden sm:inline">Sign out</span>
            </Button>
          )}
        </div>
      </header>

      <OfflineBanner />

      <div className="min-h-0 flex-1">
        {/* shortcut: this outer last-resort boundary only offers Reload in practice — its
            "Go to Today" changes the tab but doesn't reset it. Per-screen boundaries live in the layouts. */}
        <AppErrorBoundary>{isParent ? <ParentLayout /> : <AdminLayout />}</AppErrorBoundary>
      </div>

      <ConfirmDialog
        open={confirmOut}
        title="Sign out?"
        body="You'll need the password to get back in."
        confirmLabel="Sign out"
        onConfirm={() => { setConfirmOut(false); void logout(); }}
        onCancel={() => setConfirmOut(false)}
      />
    </div>
  );
}
