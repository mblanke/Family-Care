// AppShell — fixed bright header + a full-height region the role layout fills.
// Using internal scroll regions (not page scroll) gives a stable 2026 app shell:
// the header never moves, and parent/admin own their own nav + scrolling.
import { useAuth } from "./lib/auth";
import { useFontScale } from "./lib/fontScale";
import { Button } from "@/components/ui/button";
import { ParentLayout } from "./parent/ParentLayout";
import { AdminLayout } from "./admin/AdminLayout";
import { AppErrorBoundary } from "./components/AppErrorBoundary";
import { OfflineBanner } from "./components/OfflineBanner";
import { ALargeSmall, LogOut } from "lucide-react";

export function AppShell() {
  const { user, displayName, logout } = useAuth();
  const { scale, toggle } = useFontScale();
  const isParent = user?.role === "parent";

  return (
    <div className="flex h-[100dvh] flex-col bg-background text-foreground">
      <header className="z-30 flex shrink-0 items-center justify-between gap-4 border-b-2 border-border bg-card/85 px-4 py-3 pt-[max(0.75rem,env(safe-area-inset-top))] backdrop-blur-md">
        <h1 className="truncate font-display text-big font-bold">{displayName}</h1>
        <div className="flex items-center gap-touch">
          <Button
            variant="outline"
            size="sm"
            onClick={toggle}
            aria-label={scale === "large" ? "Use normal text size" : "Use larger text size"}
          >
            <ALargeSmall />
            <span className="hidden sm:inline">{scale === "large" ? "Normal" : "Larger"}</span>
          </Button>
          <Button variant="outline" size="sm" onClick={logout} aria-label="Sign out">
            <LogOut />
            <span className="hidden sm:inline">Sign out</span>
          </Button>
        </div>
      </header>

      <OfflineBanner />

      <div className="min-h-0 flex-1">
        <AppErrorBoundary>{isParent ? <ParentLayout /> : <AdminLayout />}</AppErrorBoundary>
      </div>
    </div>
  );
}
