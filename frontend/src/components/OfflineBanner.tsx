// Honest offline state: the SW serves last-known API data when the network is
// gone, and this banner labels it so saved data is never mistaken for live.
import { useEffect, useState } from "react";
import { CloudOff } from "lucide-react";

export function OfflineBanner() {
  const [offline, setOffline] = useState(!navigator.onLine);

  useEffect(() => {
    const on = () => setOffline(false);
    const off = () => setOffline(true);
    window.addEventListener("online", on);
    window.addEventListener("offline", off);
    return () => {
      window.removeEventListener("online", on);
      window.removeEventListener("offline", off);
    };
  }, []);

  if (!offline) return null;
  return (
    <div
      role="status"
      className="flex items-center justify-center gap-2 bg-secondary px-4 py-2 text-base font-semibold text-secondary-foreground"
    >
      <CloudOff className="h-5 w-5 shrink-0" aria-hidden />
      Offline — showing saved information
    </div>
  );
}
