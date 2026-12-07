"use client";

// Silent data revalidation when the app returns to the foreground: an open
// view keeps its server-prop state, so a PWA that sat in the background (or
// data changed on another device) would otherwise stay stale until a manual
// reload. Refetches are quiet — no toast, no spinner, no scroll jump.

import { useEffect, useRef } from "react";
import { shouldRevalidate } from "@/lib/revalidate";

export function useRevalidateOnForeground(
  refetch: () => Promise<void>,
): void {
  // Newest refetch callback, without re-subscribing on every render.
  const refetchRef = useRef(refetch);
  useEffect(() => {
    refetchRef.current = refetch;
  }, [refetch]);

  // Stamped when the app backgrounds and after every refetch (null until
  // then — no refetch happens on mount itself, only on a real visibility
  // transition, and the stamp on going hidden starts the 30s window).
  const lastFetchRef = useRef<number | null>(null);
  // In-flight guard: never queue a second refetch behind a running one.
  const inFlightRef = useRef(false);

  useEffect(() => {
    const onVisibilityChange = () => {
      if (document.visibilityState !== "visible") {
        // Count the fresh window from the moment the app went away.
        lastFetchRef.current = Date.now();
        return;
      }
      if (inFlightRef.current) return;
      if (!shouldRevalidate(lastFetchRef.current, Date.now())) return;

      inFlightRef.current = true;
      void refetchRef
        .current()
        .catch(() => undefined)
        .finally(() => {
          inFlightRef.current = false;
          lastFetchRef.current = Date.now();
        });
    };

    document.addEventListener("visibilitychange", onVisibilityChange);
    return () =>
      document.removeEventListener("visibilitychange", onVisibilityChange);
  }, []);
}
