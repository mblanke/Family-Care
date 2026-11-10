// Last-resort catch for render errors. Calm, directive, one big action —
// never a blank screen on the living-room iPad.
import { Component, type ReactNode } from "react";
import { RotateCw } from "lucide-react";
import { Button } from "@/components/ui/button";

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
          Nothing was lost. Reload the board to keep going.
        </p>
        <Button onClick={() => window.location.reload()}>
          <RotateCw /> Reload
        </Button>
      </div>
    );
  }
}
