// One-tap "turn on reminders" control. Hidden entirely when push is unsupported or already
// granted, so it never nags — it only appears when there's a useful action to take.
import { useEffect, useState } from "react";
import { Bell } from "lucide-react";
import { Button } from "@/components/ui/button";
import { notify } from "@/lib/toast";
import { enablePush, notificationPermission, pushSupported } from "@/lib/push";
import { useAppConfig } from "@/api/hooks";

export function EnablePushButton() {
  const { data: config } = useAppConfig();
  const [perm, setPerm] = useState<NotificationPermission | "unsupported">("default");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setPerm(notificationPermission());
  }, []);

  // Already on, blocked at the OS level, unsupported, or the server has no
  // VAPID keys → nothing actionable to show.
  if (!pushSupported() || perm === "granted" || perm === "denied" || perm === "unsupported") {
    return null;
  }
  if (config?.push_enabled === false) return null;

  async function turnOn() {
    setBusy(true);
    try {
      const ok = await enablePush();
      if (ok) {
        setPerm("granted");
        notify.success("Reminders are on for this device.");
      } else {
        notify.error("Couldn't turn on reminders. Check notification permission.");
      }
    } catch (e) {
      notify.error(e);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Button variant="outline" onClick={turnOn} disabled={busy} aria-label="Turn on reminders">
      <Bell className="h-5 w-5" /> Turn on reminders
    </Button>
  );
}
