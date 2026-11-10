// Shared motion vocabulary — the React analogue of TrueNorth's MotionService.
// Every consumer should gate with usePrefersReducedMotion(); Framer Motion also
// reads the OS setting, and index.css collapses transitions as a final safety net.
import { useEffect, useRef, useState } from "react";
import { useReducedMotion, type Variants } from "framer-motion";

/** Container that staggers its children in on mount. */
export const staggerContainer: Variants = {
  hidden: {},
  show: {
    transition: { staggerChildren: 0.06, delayChildren: 0.04 },
  },
};

/** A single item that fades + rises into place. */
export const fadeUpItem: Variants = {
  hidden: { opacity: 0, y: 16 },
  show: {
    opacity: 1,
    y: 0,
    transition: { duration: 0.42, ease: [0.16, 1, 0.3, 1] },
  },
};

/** Gentle hover lift for cards (pair with shadow-lift). */
export const hoverLift = {
  rest: { y: 0 },
  hover: { y: -3, transition: { duration: 0.2, ease: "easeOut" } },
};

/** True when the user (or OS) prefers reduced motion. */
export function usePrefersReducedMotion(): boolean {
  return useReducedMotion() ?? false;
}

/**
 * Count a number up to `value` once it is first shown. Returns the live value
 * to render. Respects reduced motion (snaps straight to the target).
 */
export function useCountUp(value: number, durationMs = 1100): number {
  const reduced = usePrefersReducedMotion();
  const [display, setDisplay] = useState(reduced ? value : 0);
  const frame = useRef<number | undefined>(undefined);
  const start = useRef<number | undefined>(undefined);

  useEffect(() => {
    if (reduced) {
      setDisplay(value);
      return;
    }
    start.current = undefined;
    function tick(now: number) {
      if (start.current === undefined) start.current = now;
      const progress = Math.min((now - start.current) / durationMs, 1);
      // easeOutCubic
      const eased = 1 - Math.pow(1 - progress, 3);
      setDisplay(Math.round(value * eased));
      if (progress < 1) frame.current = requestAnimationFrame(tick);
    }
    frame.current = requestAnimationFrame(tick);
    return () => {
      if (frame.current) cancelAnimationFrame(frame.current);
    };
  }, [value, durationMs, reduced]);

  return display;
}
