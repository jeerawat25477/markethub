"use client";

import { useSyncExternalStore } from "react";

/** Current time in whole seconds, ticking every second. null during SSR and hydration. */
export function useSecondClock(): number | null {
  return useSyncExternalStore(
    (notify) => {
      const id = setInterval(notify, 1000);
      return () => clearInterval(id);
    },
    () => Math.floor(Date.now() / 1000),
    () => null,
  );
}

const REDUCED = "(prefers-reduced-motion: reduce)";

export function usePrefersReducedMotion(): boolean {
  return useSyncExternalStore(
    (notify) => {
      const mq = window.matchMedia(REDUCED);
      mq.addEventListener("change", notify);
      return () => mq.removeEventListener("change", notify);
    },
    () => window.matchMedia(REDUCED).matches,
    () => true, // server: assume no motion until the client knows
  );
}

/** A sessionStorage value, read after hydration (null on the server and the first render). */
export function useSessionValue(read: () => string | null): string | null {
  return useSyncExternalStore(
    (notify) => {
      window.addEventListener("storage", notify);
      return () => window.removeEventListener("storage", notify);
    },
    read,
    () => null,
  );
}
