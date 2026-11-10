import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
// Self-hosted fonts (no external CDN; the iPads reach this app over Tailscale):
// Atkinson Hyperlegible body, Sora display — the liquid metal set.
import "@fontsource/atkinson-hyperlegible/400.css";
import "@fontsource/atkinson-hyperlegible/700.css";
import "@fontsource/sora/600.css";
import "@fontsource/sora/700.css";
import "./index.css";
import { QueryClientProvider } from "@tanstack/react-query";
import { ThemeProvider } from "next-themes";
import { Toaster } from "@/components/ui/sonner";
import { queryClient } from "@/lib/query";
import { App } from "./App";

function render() {
  createRoot(document.getElementById("root")!).render(
    <StrictMode>
      {/* Follows the device light/dark setting — no in-app toggle to relearn. */}
      <ThemeProvider attribute="class" defaultTheme="system" enableSystem disableTransitionOnChange>
        <QueryClientProvider client={queryClient}>
          <App />
          <Toaster />
        </QueryClientProvider>
      </ThemeProvider>
    </StrictMode>,
  );
}

// Demo mode: sample data, no backend. On in a VITE_DEMO build (shareable public
// preview), or locally via `?demo` / `?demo=parent`. Install before first render.
const demoOn =
  import.meta.env.VITE_DEMO === "true" ||
  (import.meta.env.DEV && new URLSearchParams(location.search).has("demo"));

if (demoOn) {
  import("./dev/demo").then(({ installDemo }) => {
    installDemo();
    render();
  });
} else {
  render();
}
