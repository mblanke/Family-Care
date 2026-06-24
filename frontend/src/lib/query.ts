import { QueryClient } from "@tanstack/react-query";

// Shared query client. Calm defaults for a family LAN app: don't hammer the
// API on window focus, keep data fresh for a short while, retry once.
export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      gcTime: 5 * 60_000,
      refetchOnWindowFocus: false,
      retry: 1,
    },
  },
});
