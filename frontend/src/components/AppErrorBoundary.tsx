// Last-resort catch for render errors. Calm, directive, one big action —
// never a blank screen on the living-room iPad. The layouts put one around each
// screen (keyed by tab) so the nav survives and another tab still works.
import { Component, type ReactNode } from "react";
import { Home, RotateCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { goToToday } from "@/lib/useTabParam";

export class AppErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div className="flex h-full flex-col items-center justify-center gap-4 p-10 text-center" role="alert">
        <p className="font-display text-huge font-bold">Something went wrong</p>
        <p className="max-w-sm text-base text-muted-foreground">
          Nothing was lost. Go back to Today, or reload the board to keep going.
        </p>
        <div className="flex flex-wrap justify-center gap-touch">
          <Button onClick={goToToday}>
            <Home /> Go to Today
          </Button>
          <Button variant="outline" onClick={() => window.location.reload()}>
            <RotateCw /> Reload
          </Button>
        </div>
      </div>
    );
  }
}
