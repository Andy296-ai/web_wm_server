/** Minimal external store for React's useSyncExternalStore — a mutable box with subscribe. */
export interface Store<T> {
  getSnapshot(): T;
  subscribe(listener: () => void): () => void;
  setState(updater: T | ((prev: T) => T)): void;
}

export function createStore<T>(initial: T): Store<T> {
  let state = initial;
  const listeners = new Set<() => void>();

  return {
    getSnapshot: () => state,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    setState(updater) {
      state = typeof updater === "function" ? (updater as (prev: T) => T)(state) : updater;
      listeners.forEach((l) => l());
    },
  };
}
