// Tab state synced to ?tab= in the URL. This is the whole "router":
// - boot with ?tab=meds (a push-notification deep link) → open Meds
// - browser/Android back walks tab history (popstate)
// - other params (e.g. ?demo) are preserved
import { useCallback, useEffect, useState } from "react";

export const TAB_EVENT = "fh:tabchange";

/** Leave any screen for Today (used by the per-screen error boundary). */
export function goToToday() {
  const url = new URL(window.location.href);
  url.searchParams.delete("tab");
  window.history.pushState({}, "", url);
  window.dispatchEvent(new PopStateEvent("popstate"));
}

function readTab<T extends string>(validTabs: readonly T[], fallback: T): T {
  const t = new URLSearchParams(window.location.search).get("tab");
  return t && (validTabs as readonly string[]).includes(t) ? (t as T) : fallback;
}

export function useTabParam<T extends string>(validTabs: readonly T[], fallback: T) {
  const [tab, setTabState] = useState<T>(() => readTab(validTabs, fallback));

  const setTab = useCallback(
    (next: T) => {
      setTabState((current) => {
        if (next !== current) {
          const url = new URL(window.location.href);
          if (next === fallback) url.searchParams.delete("tab");
          else url.searchParams.set("tab", next);
          window.history.pushState({}, "", url);
          // pushState fires no event; tell the header which section is showing.
          window.dispatchEvent(new Event(TAB_EVENT));
        }
        return next;
      });
    },
    [fallback],
  );

  useEffect(() => {
    const onPop = () => setTabState(readTab(validTabs, fallback));
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
    // validTabs is a stable literal list in both layouts.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fallback]);

  return [tab, setTab] as const;
}
