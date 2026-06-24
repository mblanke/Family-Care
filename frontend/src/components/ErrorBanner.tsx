// Compatibility shim → fires a sonner error toast, then clears the caller's state.
// Existing screens render `{error && <ErrorBanner message={error} onDone={...} />}`;
// this keeps that contract while routing feedback through the unified toast system.
import { useEffect } from "react";
import { toast } from "sonner";

export function ErrorBanner({ message, onDone }: { message: string; onDone: () => void }) {
  useEffect(() => {
    if (message) toast.error(message);
    onDone();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [message]);
  return null;
}
