import { toast } from "sonner";

// Centralized, in-voice feedback. Success confirms the exact action; errors are
// directive (what went wrong + what to do), never a vague apology.
export const notify = {
  saved: (message = "Saved") => toast.success(message),
  success: (message: string) => toast.success(message),
  /** Pass the caught error; falls back to a directive default. */
  error: (err: unknown, fallback = "Something went wrong — please try again") =>
    toast.error(err instanceof Error && err.message ? err.message : fallback),
};
