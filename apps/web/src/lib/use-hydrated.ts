import { useSyncExternalStore } from "react";

const noop = () => () => {};

/** False in the server HTML and on the first client render, true once React runs the page. */
export const useHydrated = () =>
  useSyncExternalStore(
    noop,
    () => true,
    () => false,
  );
