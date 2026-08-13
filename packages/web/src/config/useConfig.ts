import type { WebosConfig } from "@webos-tide/shared";
import { useSyncExternalStore } from "react";
import { configStore } from "./configStore";

export function useConfig(): WebosConfig {
  return useSyncExternalStore(configStore.subscribe, () => configStore.getSnapshot().config);
}
