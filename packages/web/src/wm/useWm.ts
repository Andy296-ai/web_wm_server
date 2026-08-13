import { useSyncExternalStore } from "react";
import { wmStore, type WmState } from "./store";
import type { WmWindow } from "./types";

/** Whole WM snapshot — reference-stable between commits, safe to destructure/useMemo from. */
export function useWmState(): WmState {
  return useSyncExternalStore(wmStore.subscribe, wmStore.getSnapshot);
}

/** One window by id — reference-stable unless that specific window changed. */
export function useWindow(id: string): WmWindow | undefined {
  return useSyncExternalStore(wmStore.subscribe, () => wmStore.getSnapshot().windows[id]);
}
