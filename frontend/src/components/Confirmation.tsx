// Compatibility shim → fires a sonner success toast, then clears the caller's state.
import { useEffect } from "react";
import { toast } from "sonner";

export function Confirmation({ message, onDone }: { message: string; onDone: () => void }) {
  useEffect(() => {
    if (message) toast.success(message);
    onDone();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [message]);
  return null;
}
