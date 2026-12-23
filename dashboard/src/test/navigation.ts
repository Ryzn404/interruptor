import { useSyncExternalStore } from "react";

const listeners = new Set<() => void>();
const replace = window.history.replaceState.bind(window.history);
window.history.replaceState = (...args) => {
  replace(...args);
  listeners.forEach((listener) => listener());
};

/** Como no Next: acompanha `window.history.replaceState`. */
export function useSearchParams() {
  const search = useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => window.location.search,
    () => "",
  );
  return new URLSearchParams(search);
}
