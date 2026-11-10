// Kiosk behaviour for the always-on board: after a stretch of no touches, the
// app drifts back home so nobody ever finds it "stuck" deep in a submenu.
import { useEffect, useRef } from "react";

const ACTIVITY_EVENTS = ["pointerdown", "keydown", "touchstart"] as const;

export function useIdleReturn(onIdle: () => void, minutes = 5) {
  const cb = useRef(onIdle);
  cb.current = onIdle;

  useEffect(() => {
    if (minutes <= 0) return;
    let timer: ReturnType<typeof setTimeout>;
    const arm = () => {
      clearTimeout(timer);
      timer = setTimeout(() => cb.current(), minutes * 60_000);
    };
    ACTIVITY_EVENTS.forEach((e) => window.addEventListener(e, arm, { passive: true }));
    arm();
    return () => {
      clearTimeout(timer);
      ACTIVITY_EVENTS.forEach((e) => window.removeEventListener(e, arm));
    };
  }, [minutes]);
}
